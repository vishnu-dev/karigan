import { NextResponse } from "next/server";
import { getDb } from "@/server/db/db";
import { resetDatabase } from "@/server/db/seed";

export async function POST() {
  const db = getDb();
  resetDatabase(db);
  return NextResponse.json({ ok: true });
}
