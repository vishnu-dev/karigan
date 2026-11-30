import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db/db";
import { getWorkshopKeyterms } from "@/server/agent/queries";
import { isSarvamEnabled, mapSarvamError, transcribeAudio } from "@/server/speech/sarvam";
import type { Lang } from "@/shared/types";

export async function POST(req: NextRequest) {
  if (!isSarvamEnabled()) {
    return NextResponse.json({ error: "SARVAM_API_KEY not set" }, { status: 503 });
  }

  try {
    const form = await req.formData();
    const audio = form.get("audio");
    const lang = (form.get("lang")?.toString() || "auto") as Lang | "auto";
    const workshopId = form.get("workshopId")?.toString() || "";

    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json({ error: "Missing or empty audio blob" }, { status: 400 });
    }

    const db = getDb();
    const keyterms = workshopId ? getWorkshopKeyterms(db, workshopId) : [];
    const result = await transcribeAudio(audio, lang, keyterms);
    return NextResponse.json(result);
  } catch (err) {
    const mapped = mapSarvamError(err);
    console.error(`[transcribe] ${mapped.status}: ${mapped.message}`);
    return NextResponse.json(
      { error: mapped.message, fallbackToBrowser: mapped.fallbackToBrowser },
      { status: mapped.status },
    );
  }
}
