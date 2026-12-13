import { beforeEach, describe, expect, it } from "vitest";
import { handleUtterance } from "@/server/agent/dialogue";
import type { GeminiGenerateResponse, GeminiLikeClient } from "@/server/agent/geminiAgent";
import { MemoryStore } from "@/server/db/memoryStore";
import { normalizeGeminiIntent } from "@/server/nlu/geminiParser";
import { IntentSchema } from "@/server/nlu/types";

const FIXED_NOW = new Date("2026-11-30T10:00:00Z");

function makeMockGeminiClient(responses: Array<GeminiGenerateResponse | Error>): GeminiLikeClient {
  let idx = 0;
  return {
    models: {
      generateContent: async () => {
        const next = responses[idx++];
        if (!next) throw new Error("No more mock responses");
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
}

describe("normalizeGeminiIntent", () => {
  it("normalizes unwrapped slots, nulls, and unit/status aliases so IntentSchema succeeds", () => {
    const rawCreate = {
      intent: {
        kind: "create_order",
        customer: "Kavitha",
        product: "kurta",
        quantity: 2,
        materials: null,
        due: "2026-12-04",
        measurements: [{ name: "chest", value: 38, unit: "inches" }],
        assignments: [{ stage: "cutting", assignee: "Ramesh" }],
      },
    };
    const normalized = normalizeGeminiIntent(rawCreate);
    const parsed = IntentSchema.safeParse(normalized);
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.kind === "create_order") {
      expect(parsed.data.customer?.value).toBe("Kavitha");
      expect(parsed.data.quantity?.value).toBe(2);
      expect(parsed.data.due?.value.isoDate).toBe("2026-12-04");
      expect(parsed.data.measurements[0].unit).toBe("in");
      expect(parsed.data.assignments[0].assignee.value).toBe("Ramesh");
    }

    const rawProgress = {
      kind: "update_progress",
      updates: [{ target: { code: "TL-101" }, stage: "cutting", status: "done" }],
    };
    const parsedProgress = IntentSchema.safeParse(normalizeGeminiIntent(rawProgress));
    expect(parsedProgress.success).toBe(true);
    if (parsedProgress.success && parsedProgress.data.kind === "update_progress") {
      expect(parsedProgress.data.updates[0].status).toBe("Completed");
    }
  });
});

describe("Gemini tool-calling conversational agent", () => {
  let store: MemoryStore;

  beforeEach(async () => {
    store = new MemoryStore(true, FIXED_NOW);
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "hi" });
  });

  it("handles natural Hinglish confirmation ('haan bhai, save kar do') via confirm_pending_action tool", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    // Seed a pending draft first using rules
    await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, due Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW, geminiClient: null },
    );

    const mockClient = makeMockGeminiClient([
      {
        functionCalls: [{ name: "confirm_pending_action", args: {} }],
      },
      {
        text: "जी बिल्कुल! Kavitha का kurta ऑर्डर सेव कर दिया है।",
      },
    ]);

    const res = await handleUtterance(store, "mem-murugan", "haan bhai, save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
      geminiClient: mockClient,
    });

    expect(res.nluEngine).toBe("gemini");
    expect(res.text).toContain("सेव कर दिया");
    expect(res.card?.type).toBe("job_card");
    if (res.card?.type === "job_card") {
      expect(res.card.mode).toBe("saved");
      expect(res.card.customerName).toBe("Kavitha");
    }
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount + 1);
  });

  it("handles compound utterance ('Friday kar do aur save kar do') across two tool rounds", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, due Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW, geminiClient: null },
    );

    const mockClient = makeMockGeminiClient([
      {
        functionCalls: [{ name: "update_pending_draft", args: { dueDate: "2026-12-04" } }],
      },
      {
        functionCalls: [{ name: "confirm_pending_action", args: {} }],
      },
      {
        text: "तारीख Friday (4 Dec) करके ऑर्डर सेव कर दिया है।",
      },
    ]);

    const res = await handleUtterance(store, "mem-murugan", "Friday kar do aur save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
      geminiClient: mockClient,
    });

    expect(res.nluEngine).toBe("gemini");
    expect(res.card?.type).toBe("job_card");
    if (res.card?.type === "job_card") {
      expect(res.card.mode).toBe("saved");
      expect(res.card.dueDate).toBe("2026-12-04");
    }
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount + 1);
  });

  it("enforces server RBAC even if Gemini attempts to call a leader-only tool for a worker", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    const mockClient = makeMockGeminiClient([
      {
        functionCalls: [
          {
            name: "draft_create_order",
            args: { customer: "Kavitha", product: "kurta", dueDate: "2026-12-04" },
          },
        ],
      },
      {
        text: "Only the workshop leader can create new orders.",
      },
    ]);

    const res = await handleUtterance(store, "mem-ramesh", "Create a new kurta order for Kavitha", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
      geminiClient: mockClient,
    });

    expect(res.nluEngine).toBe("gate");
    expect(res.card).toBeNull();
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount);
    expect(await store.getPendingAction("mem-ramesh", FIXED_NOW)).toBeNull();
  });

  it("falls back cleanly to rules when the Gemini agent throws an error", async () => {
    const beforeCount = (await store.listOrders("ws-tailoring")).length;

    await handleUtterance(
      store,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, due Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW, geminiClient: null },
    );

    const failingClient = makeMockGeminiClient([new Error("network_down")]);

    const res = await handleUtterance(store, "mem-murugan", "save kar do", {
      confidence: 0.95,
      engine: "text",
      now: new Date(FIXED_NOW.getTime() + 2000),
      geminiClient: failingClient,
    });

    expect(res.nluEngine).toBe("rules");
    expect(res.card?.type).toBe("job_card");
    if (res.card?.type === "job_card") {
      expect(res.card.mode).toBe("saved");
    }
    expect((await store.listOrders("ws-tailoring")).length).toBe(beforeCount + 1);
  });

  it("strictly instructs Gemini to reply in the selected language and refreshes prompt after switch_language", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "ta" });

    const seenInstructions: string[] = [];
    let callIdx = 0;
    const responses: GeminiGenerateResponse[] = [
      { functionCalls: [{ name: "switch_language", args: { language: "hi" } }] },
      { text: "हिन्दी में बदल दिया गया है।" },
    ];

    const capturingClient: GeminiLikeClient = {
      models: {
        generateContent: async (params) => {
          const cfg = params.config as { systemInstruction?: string } | undefined;
          if (cfg?.systemInstruction) seenInstructions.push(cfg.systemInstruction);
          return responses[callIdx++];
        },
      },
    };

    const res = await handleUtterance(store, "mem-murugan", "Switch to Hindi please", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
      geminiClient: capturingClient,
    });

    expect(seenInstructions.length).toBe(2);
    expect(seenInstructions[0]).toContain("Tamil (தமிழ்) in Tamil script");
    expect(seenInstructions[0]).toContain("LANGUAGE RULE (STRICT)");
    expect(seenInstructions[1]).toContain("Hindi (हिन्दी) in Devanagari script");
    expect(res.language).toBe("hi");
    expect(res.text).toBe("हिन्दी में बदल दिया गया है।");
  });

  it("returns localized deterministic Q&A replies in the selected language when Gemini is unavailable", async () => {
    await store.updateMember("mem-murugan", "ws-tailoring", { language: "hi" });

    const teamRes = await handleUtterance(store, "mem-murugan", "who is on my team?", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
      geminiClient: null,
    });
    expect(teamRes.language).toBe("hi");
    expect(teamRes.text).toContain("आपकी टीम:");

    const dueRes = await handleUtterance(store, "mem-murugan", "when is TL-101 due?", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
      geminiClient: null,
    });
    expect(dueRes.language).toBe("hi");
    expect(dueRes.text).toContain("डिलीवरी तारीख");
  });
});
