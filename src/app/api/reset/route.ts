import { NextRequest, NextResponse } from "next/server";
import { getDemoSessionId } from "@/server/auth/session";
import { resetDemoStore } from "@/server/db";

export async function POST(req: NextRequest) {
  const demoSessionId = getDemoSessionId(req);
  if (!demoSessionId) {
    return NextResponse.json({ error: "Reset is only available in Demo Sandbox mode." }, { status: 403 });
  }
  resetDemoStore(demoSessionId);
  return NextResponse.json({ ok: true });
}
