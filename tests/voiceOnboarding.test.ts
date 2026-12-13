import { describe, expect, it } from "vitest";
import {
  detectTradeFromText,
  parseOnboardingWithRules,
  processOnboardingUtterance,
} from "@/server/onboarding/voiceOnboarding";
import {
  computeNextOnboardingStep,
  getOnboardingCreatedMessage,
  getOnboardingPrompt,
  type OnboardingDraft,
  type OnboardingStep,
} from "@/shared/onboarding";
import type { Lang } from "@/shared/types";

function emptyDraft(lang: Lang = "en"): OnboardingDraft {
  return {
    leaderName: "",
    workshopName: "",
    city: "",
    trade: null,
    defaultLanguage: lang,
    defaultUnit: "in",
  };
}

describe("voice onboarding rule parser", () => {
  it("walks step-by-step through English voice onboarding and confirms", () => {
    let draft = emptyDraft("en");

    const r1 = parseOnboardingWithRules("My name is Murugan", draft, "leaderName");
    expect(r1.draft.leaderName).toBe("Murugan");
    expect(r1.nextStep).toBe("workshopName");
    expect(r1.confirmed).toBe(false);
    draft = r1.draft;

    const r2 = parseOnboardingWithRules("Workshop name is Sri Murugan Works", draft, "workshopName");
    expect(r2.draft.workshopName).toBe("Sri Murugan Works");
    expect(r2.nextStep).toBe("city");
    draft = r2.draft;

    const r3 = parseOnboardingWithRules("From Chennai", draft, "city");
    expect(r3.draft.city).toBe("Chennai");
    expect(r3.nextStep).toBe("trade");
    draft = r3.draft;

    const r4 = parseOnboardingWithRules("Carpentry", draft, "trade");
    expect(r4.draft.trade).toBe("carpentry");
    expect(r4.draft.defaultUnit).toBe("ft");
    expect(r4.nextStep).toBe("confirm");
    expect(r4.confirmed).toBe(false);
    draft = r4.draft;

    const r5 = parseOnboardingWithRules("Yes, confirm", draft, "confirm");
    expect(r5.confirmed).toBe(true);
    expect(r5.nextStep).toBe("confirm");
  });

  it("infers trade from workshop name and skips redundant trade question", () => {
    const draft: OnboardingDraft = {
      ...emptyDraft("en"),
      leaderName: "Murugan",
    };
    const r1 = parseOnboardingWithRules("Sri Murugan Tailors", draft, "workshopName");
    expect(r1.draft.workshopName).toBe("Sri Murugan Tailors");
    expect(r1.draft.trade).toBe("tailoring");
    expect(r1.draft.defaultUnit).toBe("in");
    expect(r1.nextStep).toBe("city");

    const r2 = parseOnboardingWithRules("Madurai", r1.draft, "city");
    expect(r2.draft.city).toBe("Madurai");
    expect(r2.nextStep).toBe("confirm");
  });

  it("extracts multiple fields from a single natural introduction", () => {
    const res = parseOnboardingWithRules(
      "My name is Ramesh, I run Ramesh Carpentry in Bengaluru",
      emptyDraft("en"),
      "leaderName",
    );
    expect(res.draft.leaderName).toBe("Ramesh");
    expect(res.draft.workshopName).toBe("Ramesh Carpentry");
    expect(res.draft.city).toBe("Bengaluru");
    expect(res.draft.trade).toBe("carpentry");
    expect(res.draft.defaultUnit).toBe("ft");
    expect(res.nextStep).toBe("confirm");
    expect(res.confirmed).toBe(false);
  });

  it("supports Tamil, Hindi, Tanglish, and Hinglish inputs and confirmations", () => {
    const ta1 = parseOnboardingWithRules("En peru Kavitha", emptyDraft("ta"), "leaderName");
    expect(ta1.draft.leaderName).toBe("Kavitha");
    expect(ta1.nextStep).toBe("workshopName");

    const hi1 = parseOnboardingWithRules("Mera naam Rajesh hai", emptyDraft("hi"), "leaderName");
    expect(hi1.draft.leaderName).toBe("Rajesh");

    const readyTa: OnboardingDraft = {
      leaderName: "Kavitha",
      workshopName: "Kavitha Boutique",
      city: "Coimbatore",
      trade: "tailoring",
      defaultLanguage: "ta",
      defaultUnit: "in",
    };
    expect(parseOnboardingWithRules("சரி", readyTa, "confirm").confirmed).toBe(true);
    expect(parseOnboardingWithRules("हाँ", { ...readyTa, defaultLanguage: "hi" }, "confirm").confirmed).toBe(true);
    expect(parseOnboardingWithRules("ಹೌದು", { ...readyTa, defaultLanguage: "kn" }, "confirm").confirmed).toBe(true);
    expect(parseOnboardingWithRules("అవును", { ...readyTa, defaultLanguage: "te" }, "confirm").confirmed).toBe(true);
    expect(parseOnboardingWithRules("ശരി", { ...readyTa, defaultLanguage: "ml" }, "confirm").confirmed).toBe(true);
  });

  it("handles edits during the confirmation step without auto-confirming", () => {
    const ready: OnboardingDraft = {
      leaderName: "Murugan",
      workshopName: "Sri Murugan Tailors",
      city: "Chennai",
      trade: "tailoring",
      defaultLanguage: "en",
      defaultUnit: "in",
    };
    const edited = parseOnboardingWithRules("Change city to Madurai", ready, "confirm");
    expect(edited.confirmed).toBe(false);
    expect(edited.draft.city).toBe("Madurai");
    expect(edited.nextStep).toBe("confirm");
    expect(edited.replyText).toContain("Madurai");
  });

  it("detects all 5 trades across scripts", () => {
    expect(detectTradeFromText("தையல்")).toBe("tailoring");
    expect(detectTradeFromText("सिलाई")).toBe("tailoring");
    expect(detectTradeFromText("बढ़ई")).toBe("carpentry");
    expect(detectTradeFromText("கொத்தனார்")).toBe("masonry");
    expect(detectTradeFromText("पेंटिंग")).toBe("painting");
    expect(detectTradeFromText("அலங்காரம்")).toBe("decoration");
  });

  it("generates localized prompts and created messages for all 6 languages", () => {
    const langs: Lang[] = ["en", "hi", "ta", "kn", "te", "ml"];
    const steps: OnboardingStep[] = ["leaderName", "workshopName", "city", "trade", "confirm"];
    for (const lang of langs) {
      const d: OnboardingDraft = {
        leaderName: "Murugan",
        workshopName: "Sri Murugan Tailors",
        city: "Chennai",
        trade: "tailoring",
        defaultLanguage: lang,
        defaultUnit: "in",
      };
      expect(computeNextOnboardingStep(d)).toBe("confirm");
      expect(getOnboardingPrompt("leaderName", emptyDraft(lang), { isGreeting: true }).length).toBeGreaterThan(10);
      for (const s of steps) {
        expect(getOnboardingPrompt(s, d).length).toBeGreaterThan(5);
      }
      expect(getOnboardingCreatedMessage(d)).toContain("Sri Murugan Tailors");
    }
  });

  it("falls back cleanly to rules in processOnboardingUtterance when Gemini key is unset", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await processOnboardingUtterance("Murugan", emptyDraft("en"), "leaderName");
      expect(res.source).toBe("rules");
      expect(res.draft.leaderName).toBe("Murugan");
      expect(res.nextStep).toBe("workshopName");
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
