import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, resolveSession } from "@/server/auth/session";
import { getTodayIso } from "@/server/nlu/dates";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";
import {
  DEFAULT_GEMINI_VOICE,
  isGeminiSpeechEnabled,
  isValidGeminiVoice,
  normalizeGeminiVoice,
  synthesizeSpeechWithGemini,
} from "@/server/speech/geminiSpeech";
import {
  isSarvamEnabled,
  isValidSarvamSpeaker,
  mapSarvamError,
  synthesizeSpeech as synthesizeWithSarvam,
} from "@/server/speech/sarvam";
import { buildTtsCacheKey, getOrSynthesizeTts } from "@/server/speech/ttsCache";

const TtsSchema = z.object({
  text: z.string().min(1).max(2500),
  lang: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).default("en"),
  speaker: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  const preferSarvam = process.env.VOICE_PROVIDER?.trim().toLowerCase() === "sarvam" && isSarvamEnabled();
  const useGemini = !preferSarvam && isGeminiSpeechEnabled();
  const useSarvam = !useGemini && isSarvamEnabled();

  if (!useGemini && !useSarvam) {
    return NextResponse.json({ error: "Cloud TTS unavailable", fallbackToBrowser: true }, { status: 503 });
  }

  const [session, rawBody] = await Promise.all([
    resolveSession(req),
    req.json().catch(() => null),
  ]);
  const isOnboarding = session.kind === "needs_onboarding";
  if (!isActiveSession(session) && !isOnboarding) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rlKey = isOnboarding
    ? `tts:onboard:${session.authUserId}`
    : session.kind === "demo"
      ? `tts:demo:${getClientIp(req.headers)}`
      : `tts:${session.workshop.id}`;
  const rlLimit = isOnboarding ? 60 : session.kind === "demo" ? 45 : 120;
  const rl = checkRateLimit(rlKey, rlLimit, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit reached", fallbackToBrowser: true },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  let todayIso: string | null = null;
  if (isActiveSession(session)) {
    todayIso = getTodayIso(new Date(), session.workshop.timezone);
    const usage = await session.store.getDailyUsage(session.workshop.id, todayIso);
    if (usage.remaining <= 0) {
      return NextResponse.json(
        { error: "Daily cloud speech quota reached", fallbackToBrowser: true },
        { status: 429 },
      );
    }
  }

  try {
    const body = TtsSchema.parse(rawBody);
    const normalizedText = body.text.trim();

    if (useGemini) {
      const requestedVoice = body.speaker && isValidGeminiVoice(body.speaker) ? body.speaker : undefined;
      const effectiveVoice = normalizeGeminiVoice(
        requestedVoice || process.env.GEMINI_TTS_VOICE?.trim() || DEFAULT_GEMINI_VOICE,
      );
      const cacheKey = buildTtsCacheKey("gemini", effectiveVoice, body.lang, normalizedText);
      const { audio, contentType, cacheHit } = await getOrSynthesizeTts(cacheKey, () =>
        synthesizeSpeechWithGemini(normalizedText, body.lang, effectiveVoice),
      );
      if (!cacheHit && isActiveSession(session) && todayIso) {
        void session.store.incrementDailyUsage(session.workshop.id, todayIso, "tts").catch((e) => {
          console.warn(
            JSON.stringify({
              level: "warn",
              component: "api.tts",
              message: `usage increment failed: ${e instanceof Error ? e.message : "unknown"}`,
            }),
          );
        });
      }
      return new NextResponse(new Uint8Array(audio), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=300",
          "X-TTS-Cache": cacheHit ? "HIT" : "MISS",
        },
      });
    }

    const requestedSpeaker = body.speaker && isValidSarvamSpeaker(body.speaker) ? body.speaker.trim().toLowerCase() : undefined;
    const envSpeaker = process.env.SARVAM_TTS_SPEAKER?.trim().toLowerCase();
    const effectiveSpeaker = requestedSpeaker || (isValidSarvamSpeaker(envSpeaker) ? envSpeaker : "priya");
    const cacheKey = buildTtsCacheKey("sarvam", effectiveSpeaker, body.lang, normalizedText);
    const { audio: mp3, contentType, cacheHit } = await getOrSynthesizeTts(cacheKey, async () => ({
      audio: await synthesizeWithSarvam(normalizedText, body.lang, effectiveSpeaker),
      contentType: "audio/mpeg",
    }));
    if (!cacheHit && isActiveSession(session) && todayIso) {
      void session.store.incrementDailyUsage(session.workshop.id, todayIso, "tts").catch((e) => {
        console.warn(
          JSON.stringify({
            level: "warn",
            component: "api.tts",
            message: `usage increment failed: ${e instanceof Error ? e.message : "unknown"}`,
          }),
        );
      });
    }
    return new NextResponse(new Uint8Array(mp3), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=300",
        "X-TTS-Cache": cacheHit ? "HIT" : "MISS",
      },
    });
  } catch (err) {
    if (useSarvam) {
      const mapped = mapSarvamError(err);
      console.error(JSON.stringify({ level: "error", component: "api.tts", status: mapped.status, message: mapped.message }));
      return NextResponse.json(
        { error: mapped.message, fallbackToBrowser: mapped.fallbackToBrowser },
        { status: mapped.status },
      );
    }
    const msg = err instanceof Error ? err.message : "TTS failed";
    console.error(JSON.stringify({ level: "error", component: "api.tts.gemini", message: msg }));
    return NextResponse.json(
      { error: "Gemini TTS temporarily unavailable — fell back to browser", fallbackToBrowser: true },
      { status: 502 },
    );
  }
}
