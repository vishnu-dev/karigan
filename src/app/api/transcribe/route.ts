import { NextRequest, NextResponse } from "next/server";
import { isActiveSession, resolveSession } from "@/server/auth/session";
import { getTodayIso } from "@/server/nlu/dates";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";
import { isGeminiSpeechEnabled, transcribeAudioWithGemini } from "@/server/speech/geminiSpeech";
import {
  isSarvamEnabled,
  isSupportedAudioMime,
  mapSarvamError,
  MAX_AUDIO_UPLOAD_BYTES,
  transcribeAudio as transcribeWithSarvam,
} from "@/server/speech/sarvam";
import type { Lang } from "@/shared/types";

export async function POST(req: NextRequest) {
  const preferSarvam = process.env.VOICE_PROVIDER?.trim().toLowerCase() === "sarvam" && isSarvamEnabled();
  const useGemini = !preferSarvam && isGeminiSpeechEnabled();
  const useSarvam = !useGemini && isSarvamEnabled();

  if (!useGemini && !useSarvam) {
    return NextResponse.json({ error: "Cloud speech unavailable", fallbackToBrowser: true }, { status: 503 });
  }

  const session = await resolveSession(req);
  const isOnboarding = session.kind === "needs_onboarding";
  if (!isActiveSession(session) && !isOnboarding) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rlKey = isOnboarding
    ? `stt:onboard:${session.authUserId}`
    : session.kind === "demo"
      ? `stt:demo:${getClientIp(req.headers)}`
      : `stt:${session.workshop.id}`;
  const rlLimit = isOnboarding ? 20 : session.kind === "demo" ? 15 : 40;
  const rl = checkRateLimit(rlKey, rlLimit, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit reached — falling back to browser speech", fallbackToBrowser: true },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  let todayIso: string | null = null;
  if (isActiveSession(session)) {
    todayIso = getTodayIso(new Date(), session.workshop.timezone);
    const usage = await session.store.getDailyUsage(session.workshop.id, todayIso);
    if (usage.remaining <= 0) {
      return NextResponse.json(
        { error: "Daily cloud speech quota reached — using browser speech", fallbackToBrowser: true },
        { status: 429 },
      );
    }
  }

  try {
    const form = await req.formData();
    const audio = form.get("audio");
    const lang = (form.get("lang")?.toString() || "auto") as Lang | "auto";

    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json({ error: "Missing or empty audio blob" }, { status: 400 });
    }
    if (audio.size > MAX_AUDIO_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Audio clip exceeds 10 MB limit" }, { status: 413 });
    }
    if (audio.type && !isSupportedAudioMime(audio.type)) {
      return NextResponse.json({ error: "Unsupported audio format" }, { status: 415 });
    }

    const keyterms = isActiveSession(session)
      ? await session.store.getWorkshopKeyterms(session.workshop.id)
      : ["Tailoring", "Carpentry", "Masonry", "Painting", "Decoration"];
    const result = useGemini
      ? await transcribeAudioWithGemini(audio, lang, keyterms)
      : await transcribeWithSarvam(audio, lang, keyterms);

    if (isActiveSession(session) && todayIso) {
      await session.store.incrementDailyUsage(session.workshop.id, todayIso, "stt");
    }
    return NextResponse.json({ ...result, engine: useGemini ? "gemini" : "sarvam" });
  } catch (err) {
    if (useSarvam) {
      const mapped = mapSarvamError(err);
      console.error(JSON.stringify({ level: "error", component: "api.transcribe", status: mapped.status, message: mapped.message }));
      return NextResponse.json(
        { error: mapped.message, fallbackToBrowser: mapped.fallbackToBrowser },
        { status: mapped.status },
      );
    }
    const msg = err instanceof Error ? err.message : "Transcription failed";
    console.error(JSON.stringify({ level: "error", component: "api.transcribe.gemini", message: msg }));
    return NextResponse.json(
      {
        error: `Gemini STT unavailable (${msg.slice(0, 100)}) — fell back to browser`,
        fallbackToBrowser: true,
      },
      { status: 502 },
    );
  }
}
