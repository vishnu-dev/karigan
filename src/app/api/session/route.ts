import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db/db";
import { getWorkshops, getWorkshopMembers, getWorkshopTeams } from "@/server/agent/queries";

export async function GET() {
  const db = getDb();
  const workshops = getWorkshops(db).map((ws) => ({
    ...ws,
    members: getWorkshopMembers(db, ws.id),
    teams: getWorkshopTeams(db, ws.id),
  }));
  return NextResponse.json({ workshops });
}

const PatchSchema = z.object({
  memberId: z.string().min(1),
  language: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).optional(),
  voiceProfile: z
    .object({
      medianF0: z.number(),
      spectralCentroid: z.number(),
      bandEnergies: z.array(z.number()),
      enrolledAt: z.string(),
    })
    .nullable()
    .optional(),
  workshopId: z.string().optional(),
  defaultUnit: z.enum(["in", "cm", "ft", "m", "mm"]).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const body = PatchSchema.parse(await req.json());
    const db = getDb();

    if (body.language) {
      db.prepare("UPDATE members SET language = ? WHERE id = ?").run(body.language, body.memberId);
    }
    if (body.voiceProfile !== undefined) {
      db.prepare("UPDATE members SET voice_profile = ? WHERE id = ?").run(
        body.voiceProfile ? JSON.stringify(body.voiceProfile) : null,
        body.memberId,
      );
    }
    if (body.workshopId && body.defaultUnit) {
      db.prepare("UPDATE workshops SET default_unit = ? WHERE id = ?").run(body.defaultUnit, body.workshopId);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 },
    );
  }
}
