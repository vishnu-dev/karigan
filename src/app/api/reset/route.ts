import { NextRequest, NextResponse } from "next/server";
import { getDemoSessionId, isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { resetDemoStore } from "@/server/db";

export async function POST(req: NextRequest) {
  const demoSessionId = getDemoSessionId(req);
  if (demoSessionId) {
    resetDemoStore(demoSessionId);
    return NextResponse.json({ ok: true, mode: "demo" });
  }

  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json(
      { error: "Only workshop leaders can reset workshop data." },
      { status: 403 },
    );
  }

  let body: { confirm?: boolean } = {};
  try {
    body = (await req.json()) as { confirm?: boolean };
  } catch {
    // Missing or invalid JSON body
  }
  if (body.confirm !== true) {
    return NextResponse.json(
      { error: "Confirmation required to reset workshop data." },
      { status: 400 },
    );
  }

  try {
    await session.store.resetWorkshopData(session.workshop.id, session.member.id);
    return NextResponse.json({ ok: true, mode: "workshop" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset workshop data." },
      { status: 500 },
    );
  }
}
