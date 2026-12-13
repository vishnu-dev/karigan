import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/server/auth/supabase";
import { getSupabaseSecretKey, getSupabaseUrl, isSupabaseConfigured } from "@/server/db";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";
import { normalizePhoneE164 } from "@/shared/phone";

const BodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send"),
    phone: z.string().min(10).max(20),
  }),
  z.object({
    action: z.literal("verify"),
    phone: z.string().min(10).max(20),
    token: z.string().min(4).max(10),
  }),
]);

function deriveSyntheticEmail(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `${digits}@phone.karigan.local`;
}

function derivePassword(phoneE164: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`karigan-fake-otp:${phoneE164}`).digest("hex");
}

export async function POST(req: NextRequest) {
  if (process.env.ENABLE_FAKE_OTP !== "true") {
    return NextResponse.json({ error: "Fake OTP is disabled." }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const rl = checkRateLimit(`fake-otp:${getClientIp(req.headers)}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many attempts. Please wait a moment." }, { status: 429 });
  }

  try {
    const body = BodySchema.parse(await req.json());
    const phone = normalizePhoneE164(body.phone);
    if (!phone) {
      return NextResponse.json({ error: "Please enter a valid 10-digit Indian mobile number." }, { status: 400 });
    }

    const expectedOtp = process.env.FAKE_OTP_CODE?.trim() || "123456";

    if (body.action === "send") {
      return NextResponse.json({ ok: true, phone, hint: expectedOtp });
    }

    if (body.token.trim() !== expectedOtp) {
      return NextResponse.json({ error: `Invalid OTP. Use ${expectedOtp} in test mode.` }, { status: 400 });
    }

    const url = getSupabaseUrl()!;
    const secretKey = getSupabaseSecretKey()!;
    const admin = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const email = deriveSyntheticEmail(phone);
    const password = derivePassword(phone, secretKey);

    // Ensure user exists in Supabase Auth (store phone in user_metadata to avoid requiring an SMS provider)
    const { error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { phone },
    });

    if (createErr && !/already/i.test(createErr.message)) {
      console.error(JSON.stringify({ level: "error", component: "auth.fake-otp", message: createErr.message }));
      return NextResponse.json({ error: createErr.message || "Could not provision test user." }, { status: 500 });
    }

    const ssr = await createSupabaseServerClient();
    if (!ssr) {
      return NextResponse.json({ error: "Supabase SSR client unavailable." }, { status: 503 });
    }

    let { error: signInErr } = await ssr.auth.signInWithPassword({ email, password });

    // If user existed previously with a different password, sync password and retry
    if (signInErr) {
      const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const existing = listData?.users?.find(
        (u) =>
          u.email === email ||
          u.phone === phone ||
          u.phone === phone.replace(/^\+/, "") ||
          u.user_metadata?.phone === phone,
      );
      if (existing) {
        await admin.auth.admin.updateUserById(existing.id, {
          email,
          password,
          email_confirm: true,
          user_metadata: { ...(existing.user_metadata ?? {}), phone },
        });
        const retry = await ssr.auth.signInWithPassword({ email, password });
        signInErr = retry.error;
      }
    }

    if (signInErr) {
      console.error(JSON.stringify({ level: "error", component: "auth.fake-otp", message: signInErr.message }));
      return NextResponse.json({ error: signInErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, phone });
  } catch {
    return NextResponse.json({ error: "Invalid OTP request." }, { status: 400 });
  }
}
