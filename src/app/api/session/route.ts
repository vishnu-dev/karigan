import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/server/db";
import { getTodayIso } from "@/server/nlu/dates";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);

  if (session.kind === "unauthenticated") {
    return NextResponse.json({
      mode: "unauthenticated",
      supabaseConfigured: session.supabaseConfigured,
      supabaseUrl: session.supabaseConfigured ? getSupabaseUrl() : null,
      supabasePublishableKey: session.supabaseConfigured ? getSupabasePublishableKey() : null,
      demoEnabled: process.env.ENABLE_DEMO_MODE === "true",
      fakeOtpEnabled: process.env.ENABLE_FAKE_OTP === "true",
    });
  }

  if (session.kind === "needs_onboarding") {
    return NextResponse.json({
      mode: "needs_onboarding",
      phone: session.phone,
    });
  }

  const todayIso = getTodayIso(new Date(), session.workshop.timezone);
  const [usage, members, teams] = await Promise.all([
    session.store.getDailyUsage(session.workshop.id, todayIso),
    session.store.getWorkshopMembers(session.workshop.id),
    session.store.getWorkshopTeams(session.workshop.id),
  ]);

  if (session.kind === "demo") {
    const allWorkshops = await session.store.getWorkshops();
    const demoWorkshops = await Promise.all(
      allWorkshops.map(async (ws) => ({
        ...ws,
        members: await session.store.getWorkshopMembers(ws.id),
        teams: await session.store.getWorkshopTeams(ws.id),
      })),
    );
    return NextResponse.json({
      mode: "demo",
      workshop: { ...session.workshop, members, teams },
      member: session.member,
      usage,
      demoWorkshops,
    });
  }

  return NextResponse.json({
    mode: "authenticated",
    workshop: { ...session.workshop, members, teams },
    member: session.member,
    usage,
  });
}

const PatchSchema = z.object({
  language: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).optional(),
  defaultUnit: z.enum(["in", "cm", "ft", "m", "mm"]).optional(),
  workshopName: z.string().min(2).max(80).optional(),
  workshopCity: z.string().min(2).max(80).optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const body = PatchSchema.parse(await req.json());

    if (body.language) {
      await session.store.updateMember(session.member.id, session.workshop.id, {
        language: body.language,
      });
    }

    if (body.defaultUnit || body.workshopName || body.workshopCity) {
      if (!isLeader(session)) {
        return NextResponse.json({ error: "Only the workshop leader can change workshop settings." }, { status: 403 });
      }
      await session.store.updateWorkshop(session.workshop.id, {
        ...(body.defaultUnit ? { default_unit: body.defaultUnit } : {}),
        ...(body.workshopName ? { name: body.workshopName.trim() } : {}),
        ...(body.workshopCity ? { city: body.workshopCity.trim() } : {}),
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid settings update" }, { status: 400 });
  }
}
