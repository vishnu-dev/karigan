import { getGeminiClient, GEMINI_TIMEOUT_MS } from "@/server/nlu/geminiParser";
import {
  computeNextOnboardingStep,
  getOnboardingPrompt,
  TRADE_DEFAULT_UNIT,
  type OnboardingDraft,
  type OnboardingStep,
} from "@/shared/onboarding";
import type { Lang, MeasurementUnit, Trade } from "@/shared/types";

export interface VoiceOnboardingResult {
  draft: OnboardingDraft;
  nextStep: OnboardingStep;
  confirmed: boolean;
  replyText: string;
  source: "gemini" | "rules";
}

const VALID_TRADES = new Set<Trade>(["tailoring", "carpentry", "masonry", "painting", "decoration"]);
const VALID_LANGS = new Set<Lang>(["en", "hi", "ta", "kn", "te", "ml"]);
const VALID_UNITS = new Set<MeasurementUnit>(["in", "cm", "ft", "m", "mm"]);

const CONFIRM_RE =
  /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|create|save|done|correct|right|looks good|go ahead|haan|ha|han|ji|theek hai|thik hai|sahi hai|banao|bana do|aama|aamaa|sari|seri|pannu|pannungga)\b|சரி|ஆமா|ஆமாம்|உருவாக்கு|हाँ|हा|जी|ठीक है|सही है|बनाओ|ಹೌದು|ಸರಿ|ರಚಿಸಿ|అవును|సరే|సృష్టించు|അതെ|ശരി|ഉണ്ടാക്കൂ)/i;

const CONFIRM_ANYWHERE_RE =
  /\b(?:confirm|yes\s+create|create\s+(?:it|workshop|now)|go\s+ahead|looks\s+good|all\s+good|that'?s\s+right|haan\s+banao|theek\s+hai|sari\s+pannu)\b|சரி|ஆமாம்|हाँ|ठीक है|ಹೌದು|ಸರಿ|అవును|సరే|അതെ|ശരി/i;

const EDIT_INTENT_RE =
  /\b(?:change|edit|wrong|not|update|instead|actually|fix|rename)\b|बदलो|बदलना|गलत|மாற்று|தவறு|ಬದಲಿಸಿ|మార్చు|മാറ്റുക/i;

const TRADE_PATTERNS: Array<{ trade: Trade; re: RegExp }> = [
  {
    trade: "tailoring",
    re: /\b(?:tailor\w*|stitch\w*|sewing|blouse|boutique|garment|dress\s*mak\w*|darzi|silai|thaiyal)\b|தையல்|சிலை|सिलाई|दर्जी|టైలర్|టైలరింగ్|തയ്യൽ|ടൈലർ|ಟೈಲರಿಂಗ್|ಟೈಲರ್/i,
  },
  {
    trade: "carpentry",
    re: /\b(?:carpent\w*|wood\s*work\w*|furniture|cabinet|timber|badhai|thachu|aachari|asari)\b|தச்சு|बढ़ई|వడ్రంగి|ആശാരി|ಬಡಗಿ/i,
  },
  {
    trade: "masonry",
    re: /\b(?:mason\w*|brick\w*|civil|construct\w*|plaster\w*|tile\w*|kothanar|rajmistri|mistri|mestri)\b|கட்டுமானம்|கொத்தனார்|राजमिस्त्री|मिस्त्री|తాపీ|మేస్త్రి|മേസ്തിരി|ಮೇಸ್ತ್ರಿ/i,
  },
  {
    trade: "painting",
    re: /\b(?:paint\w*|whitewash|polish\w*|wall\s*coat\w*)\b|பெயிண்ட்|பெயிண்டிங்|வண்ணம்|पेंट|पेंटिंग|పెయింట్|పెయింటింగ్|പെയിന്റ്|പെയിന്റിംഗ്|ಪೇಂಟ್|ಪೇಂಟಿಂಗ್/i,
  },
  {
    trade: "decoration",
    re: /\b(?:decor\w*|event\w*|flower\w*|floral|stage|pandal|mandap|shamiana|sajawat|alankaram)\b|அலங்காரம்|சஜாவட்|सजावट|डेकोरेशन|డెకరేషన్|అలంకరణ|അലങ്കാരം|ಅಲಂಕಾರ/i,
  },
];

const LANG_PATTERNS: Array<{ lang: Lang; re: RegExp }> = [
  { lang: "ta", re: /\b(?:tamil|tamizh)\b|தமிழ்/i },
  { lang: "hi", re: /\b(?:hindi)\b|हिन्दी|हिंदी/i },
  { lang: "kn", re: /\b(?:kannada)\b|ಕನ್ನಡ/i },
  { lang: "te", re: /\b(?:telugu)\b|తెలుగు/i },
  { lang: "ml", re: /\b(?:malayalam)\b|മലയാളം/i },
  { lang: "en", re: /\b(?:english)\b/i },
];

const UNIT_PATTERNS: Array<{ unit: MeasurementUnit; re: RegExp }> = [
  { unit: "in", re: /\b(?:inch|inches|in)\b/i },
  { unit: "cm", re: /\b(?:cm|cms|centimeter|centimeters|centimetre|centimetres)\b/i },
  { unit: "ft", re: /\b(?:ft|foot|feet)\b/i },
  { unit: "mm", re: /\b(?:mm|millimeter|millimeters|millimetre|millimetres)\b/i },
  { unit: "m", re: /\b(?:meter|meters|metre|metres)\b/i },
];

function cleanFieldValue(raw: string): string {
  return raw
    .replace(/^[\s,.:;-]+|[\s,.:;!?-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectTradeFromText(text: string): Trade | null {
  for (const { trade, re } of TRADE_PATTERNS) {
    if (re.test(text)) return trade;
  }
  return null;
}

export function detectLanguageFromText(text: string): Lang | null {
  const mentionsLangContext =
    /\b(?:language|speak|talk|switch|use|in|bhasha|mozhi|भाषा|மொழி|ಭಾಷೆ|భాష|ഭാഷ)\b/i.test(text) ||
    text.trim().split(/\s+/).length <= 2;
  if (!mentionsLangContext) return null;
  for (const { lang, re } of LANG_PATTERNS) {
    if (re.test(text)) return lang;
  }
  return null;
}

export function detectUnitFromText(text: string): MeasurementUnit | null {
  for (const { unit, re } of UNIT_PATTERNS) {
    if (re.test(text)) return unit;
  }
  return null;
}

function stripLeaderNamePrefix(text: string): string {
  return cleanFieldValue(
    text
      .replace(
        /^(?:hi|hello|vanakkam|namaste|namaskaram|hey|my name is|name is|i am|i'm|this is|call me|it's|its|mera naam|mera name|main|en peru|ennoda peru|naan|nanna hesaru|naa peru|ente peru)\s+/i,
        "",
      )
      .replace(/\s+(?:hai|hoon|hu|da|ji|sir|madam|anna|akka)$/i, ""),
  );
}

function stripWorkshopNamePrefix(text: string): string {
  return cleanFieldValue(
    text
      .replace(
        /^(?:my workshop(?: name)? is|workshop(?: name)? is|shop(?: name)? is|business(?: name)? is|store(?: name)? is|it is|it's|called|named|meri workshop(?: ka naam)?|meri dukan(?: ka naam)?|en kadai(?: peru)?|pattarai(?: peru)?)\s+/i,
        "",
      )
      .replace(/\s+(?:hai|nu|endru)$/i, ""),
  );
}

function stripCityPrefix(text: string): string {
  return cleanFieldValue(
    text
      .replace(
        /^(?:city is|my city is|workshop is in|located in|we are in|i am from|i'm from|from|in|at|shahar|ooru|nagar)\s+/i,
        "",
      )
      .replace(/\s+(?:hai|la|mein|me|city)$/i, ""),
  );
}

export function parseOnboardingWithRules(
  rawText: string,
  currentDraft: OnboardingDraft,
  currentStep: OnboardingStep,
): VoiceOnboardingResult {
  const text = rawText.trim();
  const next: OnboardingDraft = { ...currentDraft };
  let confirmed = false;

  if (!text) {
    const nextStep = computeNextOnboardingStep(next);
    return {
      draft: next,
      nextStep,
      confirmed: false,
      replyText: getOnboardingPrompt(nextStep, next),
      source: "rules",
    };
  }

  const explicitLang = detectLanguageFromText(text);
  if (explicitLang && /\b(?:language|speak|switch|bhasha|mozhi|भाषा|மொழி)\b/i.test(text)) {
    next.defaultLanguage = explicitLang;
  }

  if (/\b(?:unit|measurement|inch|inches|cm|centimeter|feet|foot|meter|mm)\b/i.test(text)) {
    const u = detectUnitFromText(text);
    if (u) next.defaultUnit = u;
  }

  const detectedTrade = detectTradeFromText(text);

  if (currentStep === "confirm") {
    const wantsEdit = EDIT_INTENT_RE.test(text);
    if (!wantsEdit && (CONFIRM_RE.test(text) || CONFIRM_ANYWHERE_RE.test(text))) {
      confirmed = true;
      return {
        draft: next,
        nextStep: "confirm",
        confirmed: true,
        replyText: getOnboardingPrompt("confirm", next),
        source: "rules",
      };
    }

    const cityEdit = text.match(/(?:city|place|location|shahar|ooru)\s+(?:to|is|as)?\s*([a-zA-Z\u0900-\u0D7F\s]{2,40})/i);
    const workshopEdit = text.match(
      /(?:workshop|shop|store|business)(?:\s+name)?\s+(?:to|is|as)?\s*([a-zA-Z0-9\u0900-\u0D7F\s&'-]{2,60})/i,
    );
    const nameEdit = text.match(/(?:my\s+name|leader\s+name|name)\s+(?:to|is|as)?\s*([a-zA-Z\u0900-\u0D7F\s]{2,40})/i);

    if (cityEdit?.[1]) {
      next.city = stripCityPrefix(cityEdit[1]);
    } else if (workshopEdit?.[1]) {
      next.workshopName = stripWorkshopNamePrefix(workshopEdit[1]);
    } else if (nameEdit?.[1]) {
      next.leaderName = stripLeaderNamePrefix(nameEdit[1]);
    }

    if (detectedTrade) {
      next.trade = detectedTrade;
      next.defaultUnit = TRADE_DEFAULT_UNIT[detectedTrade];
    }

    const nextStep = computeNextOnboardingStep(next);
    return {
      draft: next,
      nextStep,
      confirmed: false,
      replyText: getOnboardingPrompt(nextStep, next),
      source: "rules",
    };
  }

  let extractedMulti = false;
  const multiName = text.match(
    /(?:my name is|i am|i'm|mera naam|en peru)\s+([a-zA-Z\u0900-\u0D7F]+(?:\s+[a-zA-Z\u0900-\u0D7F]+)?)/i,
  );
  const multiCity = text.match(/\b(?:in|from|at)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)\s*$/);
  const multiWorkshop = text.match(
    /(?:workshop(?: name)? is|shop(?: name)? is|run|own)\s+([a-zA-Z0-9\u0900-\u0D7F\s&'-]{2,50}?)(?:\s+(?:in|from|at)\s+|$)/i,
  );

  if (multiName?.[1] && (multiCity?.[1] || multiWorkshop?.[1] || detectedTrade)) {
    next.leaderName = cleanFieldValue(multiName[1]);
    extractedMulti = true;
    if (multiWorkshop?.[1]) next.workshopName = cleanFieldValue(multiWorkshop[1]);
    if (multiCity?.[1]) next.city = cleanFieldValue(multiCity[1]);
    if (detectedTrade) {
      next.trade = detectedTrade;
      next.defaultUnit = TRADE_DEFAULT_UNIT[detectedTrade];
    }
  }

  if (!extractedMulti) {
    if (currentStep === "leaderName") {
      const cleaned = stripLeaderNamePrefix(text);
      if (cleaned.length >= 2 && cleaned.length <= 60) {
        next.leaderName = cleaned;
      }
    } else if (currentStep === "workshopName") {
      const cleaned = stripWorkshopNamePrefix(text);
      if (cleaned.length >= 2 && cleaned.length <= 80) {
        next.workshopName = cleaned;
        if (detectedTrade && !next.trade) {
          next.trade = detectedTrade;
          next.defaultUnit = TRADE_DEFAULT_UNIT[detectedTrade];
        }
      }
    } else if (currentStep === "city") {
      const cleaned = stripCityPrefix(text);
      if (cleaned.length >= 2 && cleaned.length <= 60) {
        next.city = cleaned;
      }
    } else if (currentStep === "trade") {
      if (detectedTrade) {
        next.trade = detectedTrade;
        next.defaultUnit = TRADE_DEFAULT_UNIT[detectedTrade];
      }
    }
  }

  const nextStep = computeNextOnboardingStep(next);
  return {
    draft: next,
    nextStep,
    confirmed,
    replyText: getOnboardingPrompt(nextStep, next),
    source: "rules",
  };
}

interface GeminiOnboardingExtraction {
  leaderName?: string | null;
  workshopName?: string | null;
  city?: string | null;
  trade?: string | null;
  defaultLanguage?: string | null;
  defaultUnit?: string | null;
  confirmed?: boolean | null;
}

async function extractWithGemini(
  text: string,
  draft: OnboardingDraft,
  currentStep: OnboardingStep,
): Promise<GeminiOnboardingExtraction | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
  const prompt = `You are Karigan's multilingual voice onboarding extractor for Indian artisan workshops.
Extract workshop onboarding fields from the user's spoken utterance (which may be in English, Hindi, Tamil, Kannada, Telugu, Malayalam, or code-mixed Tanglish/Hinglish).

Current step being asked: "${currentStep}"
Current draft state: ${JSON.stringify(draft)}
User utterance: ${JSON.stringify(text)}

Rules:
- Only populate fields that are clearly stated or answered by the user's utterance. Leave unchanged/unmentioned fields as null.
- Clean out filler words (e.g., "my name is Murugan" -> leaderName: "Murugan", "en peru Ramesh" -> leaderName: "Ramesh", "Chennai la irukku" -> city: "Chennai").
- trade must be one of: "tailoring", "carpentry", "masonry", "painting", "decoration" (or null). You may infer trade if the workshop name clearly indicates it (e.g., "Sri Murugan Tailors" -> "tailoring").
- defaultLanguage must be one of: "en", "hi", "ta", "kn", "te", "ml" (only if user explicitly asks to change language, otherwise null).
- defaultUnit must be one of: "in", "cm", "ft", "m", "mm" (only if user explicitly specifies a unit, otherwise null).
- Set confirmed: true ONLY when currentStep is "confirm" AND the user is affirming/confirming without asking for any edits.

Return ONLY valid JSON matching:
{"leaderName": string|null, "workshopName": string|null, "city": string|null, "trade": string|null, "defaultLanguage": string|null, "defaultUnit": string|null, "confirmed": boolean}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const response = await client.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
        abortSignal: controller.signal,
      },
    });
    const raw = response.text?.trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeminiOnboardingExtraction;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function processOnboardingUtterance(
  text: string,
  currentDraft: OnboardingDraft,
  currentStep: OnboardingStep,
): Promise<VoiceOnboardingResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    const nextStep = computeNextOnboardingStep(currentDraft);
    return {
      draft: currentDraft,
      nextStep,
      confirmed: false,
      replyText: getOnboardingPrompt(nextStep, currentDraft),
      source: "rules",
    };
  }

  const extracted = await extractWithGemini(trimmed, currentDraft, currentStep);
  if (!extracted) {
    return parseOnboardingWithRules(trimmed, currentDraft, currentStep);
  }

  const next: OnboardingDraft = { ...currentDraft };
  let changedAnyField = false;

  if (typeof extracted.leaderName === "string") {
    const v = cleanFieldValue(extracted.leaderName);
    if (v.length >= 2 && v.length <= 60 && v !== next.leaderName) {
      next.leaderName = v;
      changedAnyField = true;
    }
  }
  if (typeof extracted.workshopName === "string") {
    const v = cleanFieldValue(extracted.workshopName);
    if (v.length >= 2 && v.length <= 80 && v !== next.workshopName) {
      next.workshopName = v;
      changedAnyField = true;
    }
  }
  if (typeof extracted.city === "string") {
    const v = cleanFieldValue(extracted.city);
    if (v.length >= 2 && v.length <= 60 && v !== next.city) {
      next.city = v;
      changedAnyField = true;
    }
  }
  if (typeof extracted.trade === "string") {
    const t = extracted.trade.toLowerCase().trim() as Trade;
    if (VALID_TRADES.has(t) && t !== next.trade) {
      next.trade = t;
      next.defaultUnit = TRADE_DEFAULT_UNIT[t];
      changedAnyField = true;
    }
  }
  if (typeof extracted.defaultLanguage === "string") {
    const l = extracted.defaultLanguage.toLowerCase().trim() as Lang;
    if (VALID_LANGS.has(l) && l !== next.defaultLanguage) {
      next.defaultLanguage = l;
      changedAnyField = true;
    }
  }
  if (typeof extracted.defaultUnit === "string") {
    const u = extracted.defaultUnit.toLowerCase().trim() as MeasurementUnit;
    if (VALID_UNITS.has(u) && u !== next.defaultUnit) {
      next.defaultUnit = u;
      changedAnyField = true;
    }
  }

  const nextStep = computeNextOnboardingStep(next);
  const confirmed =
    currentStep === "confirm" &&
    nextStep === "confirm" &&
    !changedAnyField &&
    Boolean(extracted.confirmed);

  if (!changedAnyField && !confirmed) {
    return parseOnboardingWithRules(trimmed, currentDraft, currentStep);
  }

  return {
    draft: next,
    nextStep,
    confirmed,
    replyText: getOnboardingPrompt(nextStep, next),
    source: "gemini",
  };
}
