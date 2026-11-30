import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isSarvamEnabled, mapSarvamError, synthesizeSpeech } from "@/server/speech/sarvam";

const TtsSchema = z.object({
  text: z.string().min(1).max(2500),
  lang: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).default("en"),
  speaker: z.string().optional(),
});

export async function POST(req: NextRequest) {
  if (!isSarvamEnabled()) {
    return NextResponse.json({ error: "SARVAM_API_KEY not set" }, { status: 503 });
  }

  try {
    const body = TtsSchema.parse(await req.json());
    const mp3 = await synthesizeSpeech(body.text, body.lang, body.speaker);
    return new NextResponse(new Uint8Array(mp3), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    const mapped = mapSarvamError(err);
    console.error(`[tts] ${mapped.status}: ${mapped.message}`);
    return NextResponse.json(
      { error: mapped.message, fallbackToBrowser: mapped.fallbackToBrowser },
      { status: mapped.status },
    );
  }
}
