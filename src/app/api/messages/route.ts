import { NextRequest, NextResponse } from "next/server";
import { isActiveSession, resolveSession } from "@/server/auth/session";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const limitRaw = Number(req.nextUrl.searchParams.get("limit") || 50);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 50;
  const before = req.nextUrl.searchParams.get("before") || undefined;

  const page = await session.store.listMessages(session.member.id, { limit, before });
  return NextResponse.json(page);
}
