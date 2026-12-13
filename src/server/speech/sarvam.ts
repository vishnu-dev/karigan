import { SarvamAIClient, SarvamAIError } from "sarvamai";
import type { Lang } from "@/shared/types";

export const SARVAM_SPEAKERS_V3 = [
  "priya",
  "shubh",
  "ritu",
  "rahul",
  "pooja",
  "rohan",
  "simran",
  "kavya",
  "kavitha",
  "amit",
  "dev",
] as const;

export type SarvamSpeaker = (typeof SARVAM_SPEAKERS_V3)[number];

export const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const SARVAM_TIMEOUT_MS = Number(process.env.SARVAM_TIMEOUT_MS || 15000);

export function isSarvamEnabled(): boolean {
  return !!process.env.SARVAM_API_KEY?.trim();
}

export function isValidSarvamSpeaker(speaker?: string): speaker is SarvamSpeaker {
  if (!speaker) return false;
  return (SARVAM_SPEAKERS_V3 as readonly string[]).includes(speaker.trim().toLowerCase());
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
  "video/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/flac": "flac",
  "audio/aac": "aac",
};

export function isSupportedAudioMime(rawType?: string): boolean {
  const clean = normalizeAudioMimeType(rawType);
  return clean in MIME_TO_EXT;
}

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

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${SARVAM_TIMEOUT_MS}ms`)), SARVAM_TIMEOUT_MS),
    ),
  ]);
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

  const res = await withTimeout(
    client.speechToText.transcribe({
      file: cleanFile,
      model,
      mode: "codemix",
      language_code: langCode,
      keyterms: keyterms.slice(0, 50),
    }),
    "Sarvam STT",
  );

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
  const requested = speakerOverride?.trim().toLowerCase();
  const envDefault = process.env.SARVAM_TTS_SPEAKER?.trim().toLowerCase() || "priya";
  const speaker = (isValidSarvamSpeaker(requested) ? requested : isValidSarvamSpeaker(envDefault) ? envDefault : "priya") as "priya";
  const langCode = `${lang}-IN` as "en-IN";

  const res = await withTimeout(
    client.textToSpeech.convert({
      text: text.slice(0, 2500),
      language_code: langCode,
      model,
      speaker,
      output_audio_codec: "mp3",
      speech_sample_rate: 24000,
      enable_preprocessing: true,
    }),
    "Sarvam TTS",
  );

  const firstAudio = res.audios?.[0];
  if (!firstAudio) {
    throw new Error("Sarvam TTS returned no audio payload");
  }

  return Buffer.from(firstAudio, "base64");
}
