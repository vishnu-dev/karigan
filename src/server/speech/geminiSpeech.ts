import { GoogleGenAI } from "@google/genai";
import { normalizeAudioMimeType } from "./sarvam";
import { LANG_LABELS, type Lang } from "@/shared/types";

export const GEMINI_VOICES = [
  "Aoede",
  "Sulafat",
  "Achird",
  "Zephyr",
  "Puck",
  "Leda",
  "Kore",
  "Charon",
  "Fenrir",
  "Orus",
] as const;

export type GeminiVoice = (typeof GEMINI_VOICES)[number];

export const DEFAULT_GEMINI_VOICE: GeminiVoice = "Aoede";

const GEMINI_SPEECH_TIMEOUT_MS = Number(process.env.GEMINI_SPEECH_TIMEOUT_MS || 20000);

export function isGeminiSpeechEnabled(): boolean {
  return !!process.env.GEMINI_API_KEY?.trim();
}

export function isValidGeminiVoice(voice?: string): voice is GeminiVoice {
  if (!voice) return false;
  return (GEMINI_VOICES as readonly string[]).some(
    (v) => v.toLowerCase() === voice.trim().toLowerCase(),
  );
}

export function normalizeGeminiVoice(voice?: string): GeminiVoice {
  if (!voice) return DEFAULT_GEMINI_VOICE;
  const found = GEMINI_VOICES.find((v) => v.toLowerCase() === voice.trim().toLowerCase());
  return found ?? DEFAULT_GEMINI_VOICE;
}

let cachedClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: key });
  }
  return cachedClient;
}

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${label} timed out after ${GEMINI_SPEECH_TIMEOUT_MS}ms`)),
        GEMINI_SPEECH_TIMEOUT_MS,
      );
    }),
  ]);
}

/**
 * Wraps raw 16-bit signed little-endian mono PCM bytes into a standard RIFF/WAV buffer
 * so any browser <audio> element can play it natively.
 */
export function pcmToWavBuffer(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format = 1
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export async function transcribeAudioWithGemini(
  file: Blob,
  lang: Lang | "auto",
  keyterms: string[],
): Promise<{ text: string; language: string | null; languageProb: number | null }> {
  const client = getClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY not set");
  }

  let cleanMime = normalizeAudioMimeType(file.type);
  if (cleanMime === "video/webm") cleanMime = "audio/webm";
  if (cleanMime === "video/mp4") cleanMime = "audio/mp4";

  const bytes = Buffer.from(await file.arrayBuffer());
  const base64Audio = bytes.toString("base64");
  const model = process.env.GEMINI_STT_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";

  const langHint = lang === "auto" ? "English, Hindi, Tamil, Kannada, Telugu, Malayalam, or code-mixed (Tanglish/Hinglish)" : lang;
  const prompt = [
    "Transcribe the spoken audio accurately verbatim. Output ONLY the exact spoken words, nothing else.",
    `Expected language(s): ${langHint}.`,
    keyterms.length > 0 ? `Domain vocabulary / names: ${keyterms.slice(0, 50).join(", ")}.` : "",
    "If there is no speech or only background noise, output an empty string.",
  ]
    .filter(Boolean)
    .join(" ");

  const res = await withTimeout(
    client.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { data: base64Audio, mimeType: cleanMime } },
            { text: prompt },
          ],
        },
      ],
    }),
    "Gemini STT",
  );

  const text = (res.text ?? "").trim();
  return {
    text,
    language: lang === "auto" ? null : lang,
    languageProb: text.length > 0 ? 0.92 : 0.2,
  };
}

export async function synthesizeSpeechWithGemini(
  text: string,
  lang: Lang,
  voiceOverride?: string,
): Promise<{ audio: Buffer; contentType: string }> {
  const client = getClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY not set");
  }

  const model = process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
  const voiceName = normalizeGeminiVoice(
    voiceOverride || process.env.GEMINI_TTS_VOICE?.trim() || DEFAULT_GEMINI_VOICE,
  );

  const langName = LANG_LABELS[lang]?.name ?? "English";
  const cleanText = text.slice(0, 2500);
  const ttsPrompt =
    lang === "en"
      ? `Say in a warm, natural, friendly conversational tone: ${cleanText}`
      : `Say in a warm, natural, friendly conversational tone in ${langName}: ${cleanText}`;

  const res = await withTimeout(
    client.models.generateContent({
      model,
      contents: ttsPrompt,
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
    "Gemini TTS",
  );

  const parts = res.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new Error(`Gemini TTS (${lang}) returned no audio data`);
  }

  const rawBuffer = Buffer.from(audioPart.inlineData.data, "base64");
  const mime = (audioPart.inlineData.mimeType || "audio/L16;rate=24000").toLowerCase();

  if (mime.includes("wav")) {
    return { audio: rawBuffer, contentType: "audio/wav" };
  }
  if (mime.includes("mpeg") || mime.includes("mp3")) {
    return { audio: rawBuffer, contentType: "audio/mpeg" };
  }

  // Raw PCM (audio/L16 or audio/pcm) -> wrap in RIFF/WAV header
  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  return {
    audio: pcmToWavBuffer(rawBuffer, sampleRate, 1, 16),
    contentType: "audio/wav",
  };
}
