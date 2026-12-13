import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/server/auth/supabase";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  return NextResponse.json({ ok: true });
}
