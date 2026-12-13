import { NextResponse } from "next/server";
import { getProductionStore, isSupabaseConfigured } from "@/server/db";
import { isGeminiEnabled } from "@/server/nlu/geminiParser";
import { GEMINI_VOICES, isGeminiSpeechEnabled } from "@/server/speech/geminiSpeech";
import { isSarvamEnabled, SARVAM_SPEAKERS_V3 } from "@/server/speech/sarvam";

export async function GET() {
  let dbOk = false;
  try {
    dbOk = await getProductionStore().ping();
  } catch {
    dbOk = false;
  }

  const preferSarvam = process.env.VOICE_PROVIDER?.trim().toLowerCase() === "sarvam" && isSarvamEnabled();
  const voiceEngine: "gemini" | "sarvam" | "browser" = preferSarvam
    ? "sarvam"
    : isGeminiSpeechEnabled()
      ? "gemini"
      : isSarvamEnabled()
        ? "sarvam"
        : "browser";

  const body = {
    status: dbOk ? "ok" : "degraded",
    db: dbOk,
    supabaseConfigured: isSupabaseConfigured(),
    voiceEngine,
    liveEnabled: isGeminiSpeechEnabled(),
    sarvam: isSarvamEnabled(),
    gemini: isGeminiEnabled(),
    sttModel:
      voiceEngine === "gemini"
        ? process.env.GEMINI_STT_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"
        : process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    ttsModel:
      voiceEngine === "gemini"
        ? process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts"
        : process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3",
    defaultSpeaker:
      voiceEngine === "gemini"
        ? process.env.GEMINI_TTS_VOICE?.trim() || "Aoede"
        : process.env.SARVAM_TTS_SPEAKER?.trim() || "priya",
    speakers: voiceEngine === "gemini" ? [...GEMINI_VOICES] : [...SARVAM_SPEAKERS_V3],
  };

  return NextResponse.json(body, { status: dbOk ? 200 : 503 });
}
