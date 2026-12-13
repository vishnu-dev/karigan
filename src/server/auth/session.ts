import type { NextRequest } from "next/server";
import { getDemoStore, getProductionStore, isSupabaseConfigured } from "@/server/db";
import type { KariganStore } from "@/server/db/store";
import { normalizePhoneE164 } from "@/shared/phone";
import type { Member, Workshop } from "@/shared/types";
import { createSupabaseServerClient } from "./supabase";

export type ResolvedSession =
  | {
      kind: "authenticated";
      mode: "authenticated";
      authUserId: string;
      phone: string | null;
      member: Member;
      workshop: Workshop;
      store: KariganStore;
    }
  | {
      kind: "demo";
      mode: "demo";
      demoSessionId: string;
      member: Member;
      workshop: Workshop;
      store: KariganStore;
    }
  | {
      kind: "needs_onboarding";
      authUserId: string;
      phone: string | null;
      store: KariganStore;
    }
  | {
      kind: "unauthenticated";
      supabaseConfigured: boolean;
    };

export type ActiveWorkspaceSession = Extract<ResolvedSession, { kind: "authenticated" | "demo" }>;

const DEMO_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function getDemoSessionId(req: NextRequest): string | null {
  const raw = req.headers.get("x-karigan-demo-session")?.trim();
  if (!raw || !DEMO_ID_RE.test(raw)) return null;
  return raw;
}

export async function resolveSession(req: NextRequest): Promise<ResolvedSession> {
  // 1. Isolated "Try Demo" sandbox session
  const demoSessionId = getDemoSessionId(req);
  if (demoSessionId) {
    const store = getDemoStore(demoSessionId);
    const requestedMemberId =
      req.headers.get("x-karigan-demo-member")?.trim() ||
      req.nextUrl.searchParams.get("demoMemberId")?.trim() ||
      "mem-murugan";

    let member = await store.getMember(requestedMemberId);
    if (!member) {
      const workshops = await store.getWorkshops();
      const firstWs = workshops[0];
      const members = firstWs ? await store.getWorkshopMembers(firstWs.id) : [];
      member = members[0] ?? null;
    }
    if (!member) {
      return { kind: "unauthenticated", supabaseConfigured: isSupabaseConfigured() };
    }
    const workshop = await store.getWorkshop(member.workshop_id);
    if (!workshop) {
      return { kind: "unauthenticated", supabaseConfigured: isSupabaseConfigured() };
    }
    return {
      kind: "demo",
      mode: "demo",
      demoSessionId,
      member,
      workshop,
      store,
    };
  }

  // 2. Production Supabase Phone OTP session
  if (!isSupabaseConfigured()) {
    return { kind: "unauthenticated", supabaseConfigured: false };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { kind: "unauthenticated", supabaseConfigured: false };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { kind: "unauthenticated", supabaseConfigured: true };
  }

  const store = getProductionStore();
  const emailPhone =
    user.email && user.email.endsWith("@phone.karigan.local")
      ? user.email.split("@")[0]
      : null;
  const rawPhone =
    (user.phone && user.phone.trim()) ||
    (typeof user.user_metadata?.phone === "string" && user.user_metadata.phone.trim()) ||
    emailPhone ||
    null;
  const phone = normalizePhoneE164(rawPhone);

  // Match by auth_user_id first; if worker was pre-added by leader via phone, auto-link!
  let member = await store.getMemberByAuthUserId(user.id);
  if (!member && phone) {
    const preAdded = await store.getMemberByPhone(phone);
    if (preAdded) {
      member = (await store.linkMemberAuthUser(preAdded.id, user.id)) ?? preAdded;
    }
  }

  if (!member) {
    return {
      kind: "needs_onboarding",
      authUserId: user.id,
      phone,
      store,
    };
  }

  const workshop = await store.getWorkshop(member.workshop_id);
  if (!workshop) {
    return {
      kind: "needs_onboarding",
      authUserId: user.id,
      phone,
      store,
    };
  }

  return {
    kind: "authenticated",
    mode: "authenticated",
    authUserId: user.id,
    phone: member.phone ?? phone,
    member,
    workshop,
    store,
  };
}

export function isActiveSession(s: ResolvedSession): s is ActiveWorkspaceSession {
  return s.kind === "authenticated" || s.kind === "demo";
}

export function isLeader(session: ActiveWorkspaceSession): boolean {
  return session.member.role === "leader";
}
