import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveSession } from "@/server/auth/session";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";

const OnboardingSchema = z.object({
  workshopName: z.string().min(2).max(80),
  city: z.string().min(2).max(60),
  trade: z.enum(["tailoring", "carpentry", "masonry", "painting", "decoration"]),
  defaultLanguage: z.enum(["en", "hi", "ta", "kn", "te", "ml"]),
  defaultUnit: z.enum(["in", "cm", "ft", "m", "mm"]),
  leaderName: z.string().min(2).max(60),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`onboard:${getClientIp(req.headers)}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
  }

  const session = await resolveSession(req);
  if (session.kind !== "needs_onboarding") {
    return NextResponse.json(
      { error: session.kind === "authenticated" ? "Workshop already created" : "Please sign in with your phone first" },
      { status: session.kind === "authenticated" ? 409 : 401 },
    );
  }

  try {
    const body = OnboardingSchema.parse(await req.json());
    const { workshop, leader } = await session.store.createWorkshopWithLeader({
      name: body.workshopName,
      city: body.city,
      trade: body.trade,
      defaultLanguage: body.defaultLanguage,
      defaultUnit: body.defaultUnit,
      leaderName: body.leaderName,
      leaderPhone: session.phone,
      leaderAuthUserId: session.authUserId,
    });
    return NextResponse.json({ workshop, member: leader }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not create workshop. Please check your details." }, { status: 400 });
  }
}
