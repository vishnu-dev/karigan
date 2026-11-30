import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db/db";
import { handleUtterance } from "@/server/agent/dialogue";

const ChatSchema = z.object({
  memberId: z.string().min(1),
  text: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
  engine: z.string().optional(),
  speakerMatch: z.boolean().optional(),
  snr: z.number().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = ChatSchema.parse(await req.json());
    const db = getDb();
    const result = await handleUtterance(db, body.memberId, body.text, {
      confidence: body.confidence,
      engine: body.engine,
      speakerMatch: body.speakerMatch,
      snr: body.snr,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process message" },
      { status: 400 },
    );
  }
}
