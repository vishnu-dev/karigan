import { describe, expect, it } from "vitest";
import { parseWithRules } from "@/server/nlu/ruleParser";
import type { WorkshopContext } from "@/server/nlu/types";

const FIXED_NOW = new Date("2026-11-30T10:00:00Z");

const tailoringCtx: WorkshopContext = {
  workshopId: "ws-tailoring",
  trade: "tailoring",
  defaultUnit: "in",
  language: "ta",
  members: [
    { id: "mem-murugan", name: "Murugan", aliases: ["Murugan", "முருகன்"], role: "leader" },
    { id: "mem-ramesh", name: "Ramesh", aliases: ["Ramesh", "Rameshu", "ரமேஷ்"], role: "worker" },
    { id: "mem-imran", name: "Imran", aliases: ["Imran", "இம்ரான்"], role: "worker" },
    { id: "mem-lakshmi", name: "Lakshmi", aliases: ["Lakshmi", "Laxmi"], role: "worker" },
  ],
  teams: [],
  customers: [
    { id: "cust-meera", name: "Meera", aliases: ["Meera", "Mira", "மீரா"] },
    { id: "cust-priya", name: "Priya", aliases: ["Priya", "ப்ரியா"] },
  ],
};

const carpentryCtx: WorkshopContext = {
  workshopId: "ws-carpentry",
  trade: "carpentry",
  defaultUnit: "ft",
  language: "kn",
  members: [
    { id: "mem-venkatesh", name: "Venkatesh", aliases: ["Venkatesh"], role: "leader" },
    { id: "mem-kumar", name: "Kumar", aliases: ["Kumar", "Kumaar"], role: "worker" },
    { id: "mem-suresh", name: "Suresh", aliases: ["Suresh", "Suresha"], role: "worker" },
    { id: "mem-abdul", name: "Abdul", aliases: ["Abdul"], role: "worker" },
  ],
  teams: [],
  customers: [{ id: "cust-ravi", name: "Ravi", aliases: ["Ravi", "ரவி"] }],
};

const paintingCtx: WorkshopContext = {
  workshopId: "ws-painting",
  trade: "painting",
  defaultUnit: "ft",
  language: "hi",
  members: [
    { id: "mem-sunil", name: "Sunil", aliases: ["Sunil"], role: "leader" },
    { id: "mem-meena", name: "Meena", aliases: ["Meena"], role: "worker" },
    { id: "mem-vikram", name: "Vikram", aliases: ["Vikram"], role: "worker" },
  ],
  teams: [{ id: "team-meena", name: "Meena's team", aliases: ["Meena's team", "Meena team", "मीना की टीम"] }],
  customers: [{ id: "cust-verma", name: "Verma", aliases: ["Verma"] }],
};

describe("parseWithRules", () => {
  it("parses English tailoring kurta order with measurements, due date, and assignments", () => {
    const intent = parseWithRules(
      "New kurta for Meera, 38 chest, 42 length, ready by Thursday. Give cutting to Ramesh and stitching to Imran.",
      tailoringCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("create_order");
    if (intent.kind !== "create_order") return;
    expect(intent.customer?.value).toBe("Meera");
    expect(intent.product?.value).toContain("kurta");
    expect(intent.measurements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "chest", value: 38, unit: undefined }),
        expect.objectContaining({ name: "length", value: 42, unit: undefined }),
      ]),
    );
    expect(intent.due?.value.isoDate).toBe("2026-12-03");
    expect(intent.assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stage: "cutting", assignee: expect.objectContaining({ value: "Ramesh" }) }),
        expect.objectContaining({ stage: "stitching", assignee: expect.objectContaining({ value: "Imran" }) }),
      ]),
    );
  });

  it("parses carpentry dining table order with teak wood, six seats, and assignments", () => {
    const intent = parseWithRules(
      "Create a new dining table order for Ravi, six seats, teak wood, delivery next Friday. Assign cutting to Kumar and polishing to Suresh.",
      carpentryCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("create_order");
    if (intent.kind !== "create_order") return;
    expect(intent.customer?.value).toBe("Ravi");
    expect(intent.product?.value).toContain("dining table");
    expect(intent.materials?.value).toContain("teak wood");
    expect(intent.due?.value.isoDate).toBe("2026-12-04");
    expect(intent.assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stage: "cutting", assignee: expect.objectContaining({ value: "Kumar" }) }),
        expect.objectContaining({ stage: "polishing", assignee: expect.objectContaining({ value: "Suresh" }) }),
      ]),
    );
  });

  it("parses Tanglish code-mixed carpentry utterance", () => {
    const intent = parseWithRules(
      "Ravi oda table-ku teak wood use panni Friday delivery",
      carpentryCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("create_order");
    if (intent.kind !== "create_order") return;
    expect(intent.customer?.value).toBe("Ravi");
    expect(intent.product?.value).toContain("table");
    expect(intent.materials?.value).toContain("teak wood");
    expect(intent.due?.value.isoDate).toBe("2026-12-04");
  });

  it("parses team assignment with due date", () => {
    const intent = parseWithRules(
      "Assign the first-floor painting to Meena's team for tomorrow.",
      paintingCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("assign_work");
    if (intent.kind !== "assign_work") return;
    expect(intent.assignee.value).toBe("Meena's team");
    expect(intent.due?.value.isoDate).toBe("2026-12-01");
  });

  it("parses multi-stage progress update", () => {
    const intent = parseWithRules(
      "The dining table cutting is complete. Polishing is still pending.",
      carpentryCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("update_progress");
    if (intent.kind !== "update_progress") return;
    expect(intent.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stage: "cutting", status: "Completed" }),
        expect.objectContaining({ stage: "polishing", status: "Pending" }),
      ]),
    );
  });

  it("parses 'what's my work today?' across all 6 languages", () => {
    const utterances = [
      "What's next for me today?",
      "Enakku adutha velai enna?",
      "எனக்கு இன்னைக்கு என்ன வேலை?",
      "Mera aaj kya kaam hai?",
      "मेरा आज क्या काम है?",
      "Nanage ivattu yenu kelasa ide?",
      "Naaku eroju emi pani undi?",
      "Enikku innu entha joli?",
    ];
    for (const u of utterances) {
      const intent = parseWithRules(u, tailoringCtx, FIXED_NOW);
      expect(intent.kind, `Failed for: ${u}`).toBe("query");
      if (intent.kind === "query") {
        expect(intent.scope, `Wrong scope for: ${u}`).toBe("my_tasks");
      }
    }
  });

  it("parses confirmation and denial words across 6 languages", () => {
    for (const yes of ["yes", "haan", "aamaa", "houdu", "avunu", "athe", "हाँ", "ஆமா"]) {
      expect(parseWithRules(yes, tailoringCtx, FIXED_NOW).kind, `Failed confirm: ${yes}`).toBe("confirm");
    }
    for (const no of ["cancel", "no", "nahi", "illa", "beda", "vaddu", "venda"]) {
      expect(parseWithRules(no, tailoringCtx, FIXED_NOW).kind, `Failed deny: ${no}`).toBe("deny");
    }
  });

  it("parses voice language switch commands", () => {
    const ta = parseWithRules("Tamil-la pesu", tailoringCtx, FIXED_NOW);
    expect(ta).toEqual({ kind: "switch_language", language: "ta" });
    const hi = parseWithRules("Hindi mein bolo", tailoringCtx, FIXED_NOW);
    expect(hi).toEqual({ kind: "switch_language", language: "hi" });
    const kn = parseWithRules("ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು", tailoringCtx, FIXED_NOW);
    expect(kn).toEqual({ kind: "switch_language", language: "kn" });
  });

  it("classifies out-of-scope utterances as out_of_scope instead of workshop intents", () => {
    const outOfScopeUtterances = [
      "What's the weather today?",
      "Tell me a joke",
      "Order a pizza for me",
      "Book a flight to Delhi",
      "Is the cricket match over?",
      "Who is the prime minister of India?",
      "Write Python code to sort a list",
      "What is the gold rate today?",
      "I have a fever, suggest medicine",
      "आज का मौसम कैसा है?",
      "இன்னைக்கு வானிலை எப்படி இருக்கு?",
    ];
    for (const u of outOfScopeUtterances) {
      const intent = parseWithRules(u, tailoringCtx, FIXED_NOW);
      expect(intent.kind, `Expected out_of_scope for: ${u}`).toBe("out_of_scope");
    }
  });

  it("does not misclassify workshop utterances containing weather words as out_of_scope", () => {
    const intent = parseWithRules(
      "Exterior painting is pending because of rain",
      paintingCtx,
      FIXED_NOW,
    );
    expect(intent.kind).toBe("update_progress");
  });

  it("does not falsely trigger create_order on non-workshop sentences with generic verbs", () => {
    const intent = parseWithRules("What is the new score?", tailoringCtx, FIXED_NOW);
    expect(intent.kind).not.toBe("create_order");
  });

  it("parses natural code-mixed confirmations and denials (e.g. 'save kar do', 'rehne do')", () => {
    const confirms = [
      "save kar do",
      "save kardo",
      "haan save kar do",
      "theek hai kar do",
      "ok save kar do",
      "save pannunga",
      "save maadi",
      "save cheyandi",
      "save cheyyu",
      "looks good, go ahead",
      "yes please",
      "सेव कर दो",
      "हाँ सेव कर दो",
    ];
    for (const phrase of confirms) {
      expect(parseWithRules(phrase, tailoringCtx, FIXED_NOW, [], true).kind, `Failed confirm: ${phrase}`).toBe("confirm");
    }

    const denies = [
      "cancel kar do",
      "rehne do",
      "chhodo",
      "mat save karo",
      "save mat karo",
      "vendaam vidu",
      "never mind",
      "don't save it",
      "रद्द कर दो",
    ];
    for (const phrase of denies) {
      expect(parseWithRules(phrase, tailoringCtx, FIXED_NOW, [], true).kind, `Failed deny: ${phrase}`).toBe("deny");
    }
  });

  it("parses Hinglish pending-draft corrections when a pending action is active", () => {
    const duePatch = parseWithRules("Friday kar do", tailoringCtx, FIXED_NOW, [], true);
    expect(duePatch.kind).toBe("correction");
    if (duePatch.kind === "correction") {
      expect(duePatch.patch.due?.isoDate).toBe("2026-12-04");
    }

    const measPatch = parseWithRules("40 inch chest kar do", tailoringCtx, FIXED_NOW, [], true);
    expect(measPatch.kind).toBe("correction");
    if (measPatch.kind === "correction") {
      expect(measPatch.patch.measurements?.[0]).toEqual(expect.objectContaining({ name: "chest", value: 40, unit: "in" }));
    }
  });
});
