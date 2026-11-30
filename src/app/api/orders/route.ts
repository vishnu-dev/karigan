import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db/db";
import { listOrders } from "@/server/agent/queries";

export async function GET(req: NextRequest) {
  const workshopId = req.nextUrl.searchParams.get("workshopId");
  if (!workshopId) {
    return NextResponse.json({ error: "workshopId is required" }, { status: 400 });
  }
  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  const search = req.nextUrl.searchParams.get("search") ?? undefined;
  const db = getDb();
  const orders = listOrders(db, workshopId, { status, search });
  return NextResponse.json({ orders });
}
