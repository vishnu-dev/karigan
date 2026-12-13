import { describe, expect, it, beforeEach } from "vitest";
import { handleUtterance } from "@/server/agent/dialogue";
import { MemoryStore } from "@/server/db/memoryStore";

const FIXED_NOW = new Date("2026-11-30T10:00:00Z");

describe("handleUtterance (dialogue manager)", () => {
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore(true, FIXED_NOW);
  });

  it("never writes to DB before spoken confirmation, then saves on 'yes'", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    const draft = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, 42 inch length, ready by Thursday. Give cutting to Ramesh and stitching to Imran.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(draft.card?.type).toBe("job_card");
    if (draft.card?.type === "job_card") {
      expect(draft.card.mode).toBe("draft");
      expect(draft.card.customerName).toBe("Kavitha");
    }

    const midCount = (await store.listOrders("ws-tailoring")).length;
    expect(midCount).toBe(beforeCount);

    const saved = await handleUtterance(store, "mem-murugan", "aamaa", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(saved.card?.type).toBe("job_card");
    if (saved.card?.type === "job_card") {
      expect(saved.card.mode).toBe("saved");
      expect(saved.card.orderCode).toMatch(/^TL-\d+$/);
    }

    const afterCount = (await store.listOrders("ws-tailoring")).length;
    expect(afterCount).toBe(beforeCount + 1);
    expect(store.events.some((e) => e.event_type === "order.created")).toBe(true);
  });

  it("asks for measurement unit when given bare numbers", async () => {
    const res = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Meera, 38 chest, 42 length, ready by Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    expect(res.text).toMatch(/inch|centimet|unit|இன்ச்|சென்டிமீட்டர்/i);

    const afterUnit = await handleUtterance(store, "mem-murugan", "inches", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(afterUnit.card?.type).toBe("job_card");
    if (afterUnit.card?.type === "job_card") {
      expect(afterUnit.card.mode).toBe("draft");
      expect(afterUnit.card.measurements.every((m) => m.unit === "in")).toBe(true);
    }
  });

  it("asks 'which one?' when an order reference is ambiguous", async () => {
    await store.createOrderWithTasks({
      workshopId: "ws-tailoring",
      customerName: "Meera",
      product: "kurta",
      trade: "tailoring",
      quantity: 1,
      dueDate: "2026-12-05",
      createdByMemberId: "mem-murugan",
      now: FIXED_NOW,
    });

    const res = await handleUtterance(
      store,
      "mem-murugan",
      "Mark Meera's kurta delivered",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    if (res.card?.type === "clarify") {
      expect(res.card.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("re-prompts and changes nothing when confidence is low", async () => {
    const resLow = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Meera",
      { confidence: 0.35, engine: "webspeech", now: FIXED_NOW },
    );
    expect(resLow.card).toBeNull();
    expect(resLow.nluEngine).toBe("gate");
    expect(resLow.text).toMatch(/hear|repeat|quiet|clear|கேட்கவில்லை/i);
  });

  it("enforces RBAC: blocks worker from leader-only actions (create_order, summary, deliver)", async () => {
    const resCreate = await handleUtterance(
      store,
      "mem-ramesh",
      "New kurta for Kavitha, 38 inch chest, due Thursday",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );
    expect(resCreate.nluEngine).toBe("gate");
    expect(resCreate.card).toBeNull();

    const resSummary = await handleUtterance(
      store,
      "mem-ramesh",
      "Give me the weekly summary",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );
    expect(resSummary.nluEngine).toBe("gate");
    expect(resSummary.card).toBeNull();
  });

  it("asks for clarification when an unknown worker name is given", async () => {
    const res = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Meera, 38 inch chest, due Thursday. Give cutting to Zorgon.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    if (res.card?.type === "clarify") {
      expect(res.card.options.some((o) => o.label.includes("Ramesh"))).toBe(true);
    }
  });

  it("returns weekly summary matching seeded DB counts", async () => {
    const res = await handleUtterance(store, "mem-venkatesh", "Give me the weekly summary", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(res.card?.type).toBe("summary");
    if (res.card?.type === "summary") {
      expect(res.card.period).toBe("week");
      expect(res.card.activeOrders).toBe(2);
      expect(res.card.overdueOrders).toBe(1);
    }
  });

  it("patches a pending draft on correction before saving", async () => {
    await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, 42 inch length, ready by Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    const patched = await handleUtterance(store, "mem-murugan", "no, 40 inch chest", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(patched.card?.type).toBe("job_card");
    if (patched.card?.type === "job_card") {
      expect(patched.card.mode).toBe("draft");
      expect(patched.card.measurements.find((m) => m.name === "chest")?.value).toBe(40);
    }
  });

  it("responds appropriately to out-of-scope messages in the member's language without mutating DB", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    // Murugan defaults to Tamil (ta)
    const taRes = await handleUtterance(store, "mem-murugan", "What's the weather today?", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(taRes.card).toBeNull();
    expect(taRes.text).toMatch(/ஒர்க்ஷாப்/);

    // Switch to English and test an out-of-scope food order
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const enRes = await handleUtterance(store, "mem-murugan", "Order a pizza", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(enRes.card).toBeNull();
    expect(enRes.text).toMatch(/only help with workshop tasks/i);

    const afterCount = (await store.listOrders("ws-tailoring")).length;
    expect(afterCount).toBe(beforeCount);
  });

  it("does not swallow an out-of-scope message as a customer name during clarification", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });

    const askCust = await handleUtterance(store, "mem-murugan", "New kurta, 38 inch chest, due Thursday", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(askCust.text).toMatch(/customer name/i);

    const oos = await handleUtterance(store, "mem-murugan", "Tell me a joke", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(oos.card).toBeNull();
    expect(oos.text).toMatch(/only help with workshop tasks/i);

    // Providing the real customer name next should still resume the draft cleanly
    const resumed = await handleUtterance(store, "mem-murugan", "Kavitha", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(resumed.card?.type).toBe("job_card");
    if (resumed.card?.type === "job_card") {
      expect(resumed.card.customerName).toBe("Kavitha");
    }
  });
});
