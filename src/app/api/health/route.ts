import { NextResponse } from "next/server";
import { isSarvamEnabled, SARVAM_SPEAKERS_V3 } from "@/server/speech/sarvam";

export async function GET() {
  return NextResponse.json({
    sarvam: isSarvamEnabled(),
    gemini: !!process.env.GEMINI_API_KEY?.trim(),
    sttModel: process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    ttsModel: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3",
    defaultSpeaker: process.env.SARVAM_TTS_SPEAKER?.trim() || "priya",
    speakers: SARVAM_SPEAKERS_V3,
  });
}
