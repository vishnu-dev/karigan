import { SarvamAIClient, SarvamAIError } from "sarvamai";
import type { Lang } from "@/shared/types";

export const SARVAM_SPEAKERS_V3 = ["priya", "shubh", "ritu", "rahul", "pooja", "rohan", "simran", "kavya", "kavitha", "amit", "dev"] as const;

export function isSarvamEnabled(): boolean {
  return !!process.env.SARVAM_API_KEY?.trim();
}

let cachedClient: SarvamAIClient | null = null;
function getClient(): SarvamAIClient | null {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) return null;
  if (!cachedClient) {
    cachedClient = new SarvamAIClient({ apiSubscriptionKey: key });
  }
  return cachedClient;
}

export interface SarvamErrorInfo {
  status: number;
  message: string;
  fallbackToBrowser: boolean;
}

export function normalizeAudioMimeType(rawType?: string): string {
  const base = (rawType ?? "").split(";")[0].trim().toLowerCase();
  if (!base) return "audio/webm";
  return base;
}

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/flac": "flac",
  "audio/aac": "aac",
};

export async function normalizeAudioBlob(file: Blob): Promise<File> {
  const cleanType = normalizeAudioMimeType(file.type);
  const ext = MIME_TO_EXT[cleanType] ?? "webm";
  const bytes = await file.arrayBuffer();
  return new File([bytes], `utterance.${ext}`, { type: cleanType });
}

export function mapSarvamError(err: unknown): SarvamErrorInfo {
  if (err instanceof SarvamAIError) {
    const code = err.statusCode ?? 500;
    const bodyMsg =
      typeof err.body === "object" &&
      err.body !== null &&
      "error" in err.body &&
      typeof (err.body as { error?: { message?: unknown } }).error?.message === "string"
        ? (err.body as { error: { message: string } }).error.message
        : null;
    if (code === 403) {
      return { status: 403, message: "Sarvam key invalid", fallbackToBrowser: false };
    }
    if (code === 402) {
      return { status: 402, message: "Sarvam credits exhausted", fallbackToBrowser: true };
    }
    if (code === 429 || code >= 500) {
      return { status: code, message: "Sarvam temporarily unavailable — fell back to browser", fallbackToBrowser: true };
    }
    return {
      status: code,
      message: bodyMsg ? `Sarvam error (${code}): ${bodyMsg}` : `Sarvam error (${code})`,
      fallbackToBrowser: true,
    };
  }
  return { status: 500, message: "Speech service error — fell back to browser", fallbackToBrowser: true };
}

export async function transcribeAudio(
  file: Blob,
  lang: Lang | "auto",
  keyterms: string[],
): Promise<{ text: string; language: string | null; languageProb: number | null }> {
  const client = getClient();
  if (!client) {
    throw new Error("SARVAM_API_KEY not set");
  }

  const cleanFile = await normalizeAudioBlob(file);
  const model = (process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4") as "saaras:v4";
  const langCode = (lang === "auto" ? "unknown" : `${lang}-IN`) as "unknown";

  const res = await client.speechToText.transcribe({
    file: cleanFile,
    model,
    mode: "codemix",
    language_code: langCode,
    keyterms: keyterms.slice(0, 50),
  });

  return {
    text: res.transcript ?? "",
    language: res.language_code ?? null,
    languageProb: res.language_probability ?? null,
  };
}

export async function synthesizeSpeech(
  text: string,
  lang: Lang,
  speakerOverride?: string,
): Promise<Buffer> {
  const client = getClient();
  if (!client) {
    throw new Error("SARVAM_API_KEY not set");
  }

  const model = (process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3") as "bulbul:v3";
  const speaker = (speakerOverride?.trim() || process.env.SARVAM_TTS_SPEAKER?.trim() || "priya") as "priya";
  const langCode = `${lang}-IN` as "en-IN";

  const res = await client.textToSpeech.convert({
    text: text.slice(0, 2500),
    language_code: langCode,
    model,
    speaker,
    output_audio_codec: "mp3",
    speech_sample_rate: 24000,
    enable_preprocessing: true,
  });

  return Buffer.from(res.audios[0], "base64");
}
