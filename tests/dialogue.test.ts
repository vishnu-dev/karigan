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

  it("handles conversational greetings, thanks, and general questions in the member's language", async () => {
    // mem-murugan defaults to Tamil; switch to English first to test English, then Tamil
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const hi = await handleUtterance(store, "mem-murugan", "Hi", { confidence: 0.95, engine: "text", now: FIXED_NOW });
    expect(hi.card).toBeNull();
    expect(hi.text).toMatch(/hello murugan/i);

    const thx = await handleUtterance(store, "mem-murugan", "Thanks!", { confidence: 0.95, engine: "text", now: FIXED_NOW });
    expect(thx.text).toMatch(/welcome/i);

    const who = await handleUtterance(store, "mem-murugan", "Who are you?", { confidence: 0.95, engine: "text", now: FIXED_NOW });
    expect(who.text).toMatch(/karigan/i);

    await store.updateMember("mem-murugan", "ws-tailoring", { language: "ta" });
    const vanakkam = await handleUtterance(store, "mem-murugan", "Vanakkam", { confidence: 0.95, engine: "text", now: FIXED_NOW });
    expect(vanakkam.text).toContain("வணக்கம்");
  });

  it("answers follow-up questions using conversation history (measurements, due date, assignees)", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });

    // Turn 1: look up Meera's order
    const lookup = await handleUtterance(store, "mem-murugan", "Show Meera's orders", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(lookup.card?.type).toBe("task_list");

    // Turn 2: follow-up about measurements using pronoun "its"
    const meas = await handleUtterance(store, "mem-murugan", "What are its measurements?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(meas.text).toMatch(/measurements|chest|length/i);

    // Turn 3: follow-up about due date using pronoun "it"
    const due = await handleUtterance(store, "mem-murugan", "When is it due?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 4000),
    });
    expect(due.text).toMatch(/due/i);

    // Turn 4: follow-up about assignee
    const who = await handleUtterance(store, "mem-murugan", "Who is working on it?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 6000),
    });
    expect(who.text).toMatch(/Ramesh|Imran|Lakshmi|tasks/i);

    // Turn 5: status question should NOT trigger a progress mutation draft
    const statusQ = await handleUtterance(store, "mem-murugan", "Is it done?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 8000),
    });
    expect(statusQ.card).toBeNull();
    expect(statusQ.text).toMatch(/currently/i);
  });

  it("resolves follow-up actions on the previously discussed order", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });

    await handleUtterance(store, "mem-murugan", "Show Meera's orders", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    const assign = await handleUtterance(store, "mem-murugan", "Assign ironing to Lakshmi", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(assign.card?.type).toBe("job_card");
    if (assign.card?.type === "job_card") {
      expect(assign.card.mode).toBe("draft");
      expect(assign.card.customerName).toBe("Meera");
      expect(assign.card.assignments[0].assigneeName).toBe("Lakshmi");
    }
  });

  it("answers team & workload conversational questions and enforces RBAC for workers", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    await store.updateMember("mem-ramesh", "ws-tailoring", { language: "en" });

    const team = await handleUtterance(store, "mem-murugan", "Who is on my team?", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(team.text).toContain("Ramesh");
    expect(team.text).toContain("Imran");

    const load = await handleUtterance(store, "mem-murugan", "How many tasks does Ramesh have?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(load.text).toMatch(/Ramesh has/i);

    // Worker asking about another worker's workload is gated by RBAC
    const workerBlocked = await handleUtterance(store, "mem-ramesh", "How many tasks does Imran have?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 4000),
    });
    expect(workerBlocked.text).toMatch(/only the workshop leader/i);
  });

  it("answers a side question without cancelling a pending draft confirmation", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    const draft = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, due Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );
    expect(draft.card?.type).toBe("job_card");

    // Ask a side question while confirmation is pending
    const sideQ = await handleUtterance(store, "mem-murugan", "Who is on my team?", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(sideQ.text).toContain("Ramesh");

    // Now confirm the original draft — it should still be active and save!
    const saved = await handleUtterance(store, "mem-murugan", "yes", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 4000),
    });
    expect(saved.card?.type).toBe("job_card");
    if (saved.card?.type === "job_card") {
      expect(saved.card.mode).toBe("saved");
    }
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount + 1);
  });

  it("handles follow-up worker reply after unknown worker on assign_work", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const orders = await store.listOrders("ws-tailoring");
    const targetCode = orders[0].code;

    const clarify = await handleUtterance(
      store,
      "mem-murugan",
      `Assign ${targetCode} ironing to Zorgon`,
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );
    expect(clarify.card?.type).toBe("clarify");

    const followUp = await handleUtterance(store, "mem-murugan", "Lakshmi", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(followUp.card?.type).toBe("job_card");
    if (followUp.card?.type === "job_card") {
      expect(followUp.card.mode).toBe("draft");
      expect(followUp.card.assignments[0].assigneeName).toBe("Lakshmi");
    }
  });

  it("saves a pending draft when the user says 'save kar do'", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    const draft = await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, 42 inch length, ready by Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );
    expect(draft.card?.type).toBe("job_card");

    const saved = await handleUtterance(store, "mem-murugan", "save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(saved.card?.type).toBe("job_card");
    if (saved.card?.type === "job_card") {
      expect(saved.card.mode).toBe("saved");
    }
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount + 1);
  });

  it("responds with nothingPending instead of unknownText when 'save kar do' is said with no pending action", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const res = await handleUtterance(store, "mem-murugan", "save kar do", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(res.card).toBeNull();
    expect(res.text).toMatch(/nothing is waiting to be saved/i);
  });

  it("does not swallow 'save kar do' as a customer name while awaiting missing customer clarification", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    const askCust = await handleUtterance(store, "mem-murugan", "New kurta, 38 inch chest, due Thursday", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(askCust.text).toMatch(/customer name/i);

    const prematureConfirm = await handleUtterance(store, "mem-murugan", "save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 1000),
    });
    expect(prematureConfirm.text).toMatch(/customer name/i);
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount);
  });

  it("patches a pending draft via Hinglish correction ('Friday kar do') and then saves on 'haan save kar do'", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "en" });
    await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, due Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    const patched = await handleUtterance(store, "mem-murugan", "Friday kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 1000),
    });
    expect(patched.card?.type).toBe("job_card");
    if (patched.card?.type === "job_card") {
      expect(patched.card.mode).toBe("draft");
      expect(patched.card.dueDate).toBe("2026-12-04");
    }

    const saved = await handleUtterance(store, "mem-murugan", "haan save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
    });
    expect(saved.card?.type).toBe("job_card");
    if (saved.card?.type === "job_card") {
      expect(saved.card.mode).toBe("saved");
      expect(saved.card.dueDate).toBe("2026-12-04");
    }
  });
});
