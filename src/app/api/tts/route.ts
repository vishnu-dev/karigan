import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, resolveSession } from "@/server/auth/session";
import { getTodayIso } from "@/server/nlu/dates";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";
import {
  isSarvamEnabled,
  isValidSarvamSpeaker,
  mapSarvamError,
  synthesizeSpeech,
} from "@/server/speech/sarvam";

const TtsSchema = z.object({
  text: z.string().min(1).max(2500),
  lang: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).default("en"),
  speaker: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  if (!isSarvamEnabled()) {
    return NextResponse.json({ error: "Cloud TTS unavailable", fallbackToBrowser: true }, { status: 503 });
  }

  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rlKey = session.kind === "demo" ? `tts:demo:${getClientIp(req.headers)}` : `tts:${session.workshop.id}`;
  const rl = checkRateLimit(rlKey, session.kind === "demo" ? 20 : 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit reached", fallbackToBrowser: true },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  const todayIso = getTodayIso(new Date(), session.workshop.timezone);
  const usage = await session.store.getDailyUsage(session.workshop.id, todayIso);
  if (usage.remaining <= 0) {
    return NextResponse.json(
      { error: "Daily cloud speech quota reached", fallbackToBrowser: true },
      { status: 429 },
    );
  }

  try {
    const body = TtsSchema.parse(await req.json());
    if (body.speaker && !isValidSarvamSpeaker(body.speaker)) {
      return NextResponse.json({ error: "Unsupported TTS speaker" }, { status: 400 });
    }
    const mp3 = await synthesizeSpeech(body.text, body.lang, body.speaker);
    await session.store.incrementDailyUsage(session.workshop.id, todayIso, "tts");
    return new NextResponse(new Uint8Array(mp3), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    const mapped = mapSarvamError(err);
    console.error(JSON.stringify({ level: "error", component: "api.tts", status: mapped.status, message: mapped.message }));
    return NextResponse.json(
      { error: mapped.message, fallbackToBrowser: mapped.fallbackToBrowser },
      { status: mapped.status },
    );
  }
}
