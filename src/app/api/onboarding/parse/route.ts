import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveSession } from "@/server/auth/session";
import { processOnboardingUtterance } from "@/server/onboarding/voiceOnboarding";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";

const OnboardingParseSchema = z.object({
  text: z.string().min(1).max(400),
  step: z.enum(["leaderName", "workshopName", "city", "trade", "confirm"]),
  draft: z.object({
    leaderName: z.string().max(60),
    workshopName: z.string().max(80),
    city: z.string().max(60),
    trade: z.enum(["tailoring", "carpentry", "masonry", "painting", "decoration"]).nullable(),
    defaultLanguage: z.enum(["en", "hi", "ta", "kn", "te", "ml"]),
    defaultUnit: z.enum(["in", "cm", "ft", "m", "mm"]),
  }),
});

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.kind !== "needs_onboarding") {
    return NextResponse.json(
      { error: session.kind === "authenticated" ? "Workshop already created" : "Please sign in with your phone first" },
      { status: session.kind === "authenticated" ? 409 : 401 },
    );
  }

  const rl = checkRateLimit(`onboard:parse:${session.authUserId}:${getClientIp(req.headers)}`, 40, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  try {
    const body = OnboardingParseSchema.parse(await req.json());
    const result = await processOnboardingUtterance(body.text, body.draft, body.step);
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not understand input. Please try again." }, { status: 400 });
  }
}
