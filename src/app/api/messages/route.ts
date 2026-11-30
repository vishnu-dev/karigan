import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db/db";
import type { ChatMessage, Lang, MessageCard } from "@/shared/types";

interface RawMsg {
  id: string;
  workshop_id: string;
  member_id: string;
  role: "user" | "assistant";
  text: string;
  card: string | null;
  language: Lang;
  confidence: number | null;
  stt_engine: string | null;
  created_at: string;
}

export async function GET(req: NextRequest) {
  const memberId = req.nextUrl.searchParams.get("memberId");
  if (!memberId) {
    return NextResponse.json({ error: "memberId is required" }, { status: 400 });
  }
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM messages WHERE member_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 100")
    .all(memberId) as RawMsg[];

  const messages: ChatMessage[] = rows.map((r) => ({
    ...r,
    card: r.card ? (JSON.parse(r.card) as MessageCard) : null,
  }));

  return NextResponse.json({ messages });
}
