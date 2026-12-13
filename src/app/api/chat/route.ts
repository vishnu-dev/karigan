import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleUtterance } from "@/server/agent/dialogue";
import { isActiveSession, resolveSession } from "@/server/auth/session";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";

const ChatSchema = z.object({
  text: z.string().min(1).max(2000),
  confidence: z.number().min(0).max(1).optional(),
  engine: z.string().max(40).optional(),
  snr: z.number().optional(),
  language: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).optional(),
});

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rlKey = session.kind === "demo" ? `chat:demo:${getClientIp(req.headers)}` : `chat:${session.workshop.id}`;
  const rl = checkRateLimit(rlKey, session.kind === "demo" ? 30 : 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many messages. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  try {
    const body = ChatSchema.parse(await req.json());
    if (body.language && body.language !== session.member.language) {
      await session.store.updateMember(session.member.id, session.workshop.id, {
        language: body.language,
      });
    }
    const result = await handleUtterance(session.store, session.member.id, body.text, {
      confidence: body.confidence,
      engine: body.engine,
      snr: body.snr,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", component: "api.chat", message: err instanceof Error ? err.message : "unknown" }));
    return NextResponse.json({ error: "Failed to process message" }, { status: 400 });
  }
}
