import { NextResponse } from "next/server";
import { getProductionStore, isSupabaseConfigured } from "@/server/db";
import { isGeminiEnabled } from "@/server/nlu/geminiParser";
import { isSarvamEnabled, SARVAM_SPEAKERS_V3 } from "@/server/speech/sarvam";

export async function GET() {
  let dbOk = false;
  try {
    dbOk = await getProductionStore().ping();
  } catch {
    dbOk = false;
  }

  const body = {
    status: dbOk ? "ok" : "degraded",
    db: dbOk,
    supabaseConfigured: isSupabaseConfigured(),
    sarvam: isSarvamEnabled(),
    gemini: isGeminiEnabled(),
    sttModel: process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    ttsModel: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3",
    defaultSpeaker: process.env.SARVAM_TTS_SPEAKER?.trim() || "priya",
    speakers: SARVAM_SPEAKERS_V3,
  };

  return NextResponse.json(body, { status: dbOk ? 200 : 503 });
}
