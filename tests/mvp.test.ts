import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/server/db/memoryStore";
import { getTodayIso, resolveDateExpr } from "@/server/nlu/dates";
import { checkRateLimit } from "@/server/security/rateLimit";
import { isSupportedAudioMime, isValidSarvamSpeaker } from "@/server/speech/sarvam";
import { buildWhatsAppOrderUrl, normalizePhoneE164 } from "@/shared/phone";

describe("MVP Production Hardening", () => {
  it("resolves IST (Asia/Kolkata) dates accurately even between 00:00 and 05:30 IST", () => {
    // 2026-12-01 20:00 UTC === 2026-12-02 01:30 IST (Wednesday)
    const lateUtc = new Date("2026-12-01T20:00:00Z");
    expect(getTodayIso(lateUtc, "Asia/Kolkata")).toBe("2026-12-02");
    expect(resolveDateExpr("ready today", lateUtc, "Asia/Kolkata")?.isoDate).toBe("2026-12-02");
    expect(resolveDateExpr("due tomorrow", lateUtc, "Asia/Kolkata")?.isoDate).toBe("2026-12-03");
  });

  it("matches native Indian script weekday names (Unicode boundaries)", () => {
    // Monday 2026-11-30 IST -> Friday is 2026-12-04, Thursday is 2026-12-03
    const monday = new Date("2026-11-30T06:00:00Z");
    expect(resolveDateExpr("வெள்ளி டெலிவரி", monday)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("शुक्रवार को", monday)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("ಗುರುವಾರ", monday)?.isoDate).toBe("2026-12-03");
    expect(resolveDateExpr("శుక్రవారం", monday)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("വെള്ളി", monday)?.isoDate).toBe("2026-12-04");
  });

  it("normalizes Indian phone numbers to E.164 and builds localized WhatsApp wa.me links", () => {
    expect(normalizePhoneE164("98400 12345")).toBe("+919840012345");
    expect(normalizePhoneE164("09840012345")).toBe("+919840012345");
    expect(normalizePhoneE164("+91 98400-12345")).toBe("+919840012345");
    expect(normalizePhoneE164("12345")).toBeNull();

    const url = buildWhatsAppOrderUrl({
      phone: "9840012345",
      customerName: "Kavitha",
      product: "kurta",
      orderCode: "TL-105",
      workshopName: "Sri Murugan Tailors",
      status: "Completed",
      lang: "ta",
    });
    expect(url).toContain("https://wa.me/919840012345?text=");
    expect(decodeURIComponent(url!)).toContain("TL-105");
    expect(decodeURIComponent(url!)).toContain("வணக்கம் Kavitha");
  });

  it("paginates messages newest-first so messages beyond 100 are never hidden", async () => {
    const store = new MemoryStore(true);
    for (let i = 1; i <= 120; i++) {
      await store.saveMessage({
        workshopId: "ws-tailoring",
        memberId: "mem-murugan",
        role: "user",
        text: `msg-${i}`,
        card: null,
        language: "en",
        confidence: 1,
        sttEngine: "text",
        now: new Date(Date.UTC(2026, 10, 30, 10, 0, i)),
      });
    }

    const page1 = await store.listMessages("mem-murugan", { limit: 50 });
    expect(page1.messages).toHaveLength(50);
    expect(page1.messages[0].text).toBe("msg-71");
    expect(page1.messages[49].text).toBe("msg-120");
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe(page1.messages[0].id);

    const page2 = await store.listMessages("mem-murugan", { limit: 50, before: page1.nextCursor! });
    expect(page2.messages).toHaveLength(50);
    expect(page2.messages[0].text).toBe("msg-21");
    expect(page2.messages[49].text).toBe("msg-70");
    expect(page2.hasMore).toBe(true);
  });

  it("enforces daily workshop quotas and burst rate limiting", async () => {
    const store = new MemoryStore(true);
    const u0 = await store.getDailyUsage("ws-tailoring", "2026-11-30");
    expect(u0.sttCalls).toBe(0);
    const u1 = await store.incrementDailyUsage("ws-tailoring", "2026-11-30", "stt");
    expect(u1.sttCalls).toBe(1);
    expect(u1.remaining).toBe(u0.dailyAiLimit - 1);

    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, 2000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, 3000).allowed).toBe(false);
  });

  it("validates Sarvam speaker allowlist and audio MIME types", () => {
    expect(isValidSarvamSpeaker("priya")).toBe(true);
    expect(isValidSarvamSpeaker("unknown_voice")).toBe(false);
    expect(isSupportedAudioMime("audio/webm;codecs=opus")).toBe(true);
    expect(isSupportedAudioMime("audio/mp4")).toBe(true);
    expect(isSupportedAudioMime("application/javascript")).toBe(false);
  });

  it("matches pre-added worker added as 919554433221 when they sign in", async () => {
    const store = new MemoryStore(false);
    const { workshop } = await store.createWorkshopWithLeader({
      name: "Sri Murugan Tailors",
      city: "Chennai",
      trade: "tailoring",
      defaultLanguage: "ta",
      defaultUnit: "in",
      leaderName: "Murugan",
      leaderPhone: "9840011101",
      leaderAuthUserId: "auth-leader-1",
    });

    const added = await store.createMember({
      workshopId: workshop.id,
      name: "Ramesh",
      phone: "919554433221",
      role: "worker",
      language: "ta",
    });
    expect(added.phone).toBe("+919554433221");

    const found = await store.getMemberByPhone("9554433221");
    expect(found?.id).toBe(added.id);
    expect(found?.workshop_id).toBe(workshop.id);

    const linked = await store.linkMemberAuthUser(added.id, "auth-worker-1");
    expect(linked?.auth_user_id).toBe("auth-worker-1");
  });

  it("saves user message strictly before assistant reply", async () => {
    const store = new MemoryStore(true);
    const { handleUtterance } = await import("@/server/agent/dialogue");
    await handleUtterance(store, "mem-murugan", "Give me the weekly summary", {
      confidence: 0.95,
      engine: "text",
      now: new Date("2026-12-01T10:00:00Z"),
    });
    const page = await store.listMessages("mem-murugan", { limit: 10 });
    expect(page.messages).toHaveLength(2);
    expect(page.messages[0].role).toBe("user");
    expect(page.messages[1].role).toBe("assistant");
    expect(new Date(page.messages[1].created_at).getTime()).toBeGreaterThan(
      new Date(page.messages[0].created_at).getTime(),
    );
  });

  it("resets operational data for one workshop without affecting its roster, quota, or other workshops", async () => {
    const store = new MemoryStore(true);
    await store.saveMessage({
      workshopId: "ws-tailoring",
      memberId: "mem-murugan",
      role: "user",
      text: "Hello",
      card: null,
      language: "en",
      confidence: 1,
      sttEngine: "text",
    });
    await store.setPendingAction({
      memberId: "mem-murugan",
      workshopId: "ws-tailoring",
      actionType: "create_order",
      payload: {},
      summaryText: "Pending",
      card: null,
    });
    await store.incrementDailyUsage("ws-tailoring", "2026-12-01", "stt");

    const membersBefore = await store.getWorkshopMembers("ws-tailoring");
    const otherOrdersBefore = await store.listOrders("ws-carpentry");
    expect(otherOrdersBefore.length).toBeGreaterThan(0);

    await store.resetWorkshopData("ws-tailoring", "mem-murugan");

    expect(await store.listOrders("ws-tailoring")).toHaveLength(0);
    expect(await store.getWorkshopCustomers("ws-tailoring")).toHaveLength(0);
    expect((await store.listMessages("mem-murugan")).messages).toHaveLength(0);
    expect(await store.getPendingAction("mem-murugan")).toBeNull();
    expect(await store.getMemberTasks(membersBefore[0])).toHaveLength(0);

    // Preserved: workshop, members, usage quota, and other workshops
    expect(await store.getWorkshop("ws-tailoring")).not.toBeNull();
    expect(await store.getWorkshopMembers("ws-tailoring")).toHaveLength(membersBefore.length);
    expect((await store.getDailyUsage("ws-tailoring", "2026-12-01")).sttCalls).toBe(1);
    expect(await store.listOrders("ws-carpentry")).toHaveLength(otherOrdersBefore.length);
  });
});
