import { resolveDateExpr } from "./dates";
import { detectLanguageSwitch } from "./language";
import { matchEntity } from "./phonetics";
import type {
  ChatAspect,
  ConversationTurn,
  Intent,
  Measurement,
  MeasurementUnit,
  OrderRef,
  Period,
  Slot,
  TaskStatus,
  WorkshopContext,
} from "./types";

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  "thirty-eight": 38, "thirty eight": 38, "forty-two": 42, "forty two": 42,
  ek: 1, do: 2, teen: 3, chaar: 4, paanch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  bees: 20, adhtis: 38, bayalis: 42,
  onnu: 1, rendu: 2, moonu: 3, naalu: 4, anju: 5, aaru: 6, ezhu: 7, ettu: 8, ombadhu: 9, patthu: 10,
  irupadhu: 20, muppatthettu: 38, naarpatthirendu: 42,
  ondu: 1, eradu: 2, mooru: 3, naalku: 4, aidu: 5,
  okati: 1, rendu_te: 2, moodu: 3, naalugu: 4, aidu_te: 5,
};

const CONFIRM_PREFIX =
  "(?:yes|yeah|yep|yup|ok|okay|sure|haan|ha|han|haanji|hanji|ji|ji haan|haan ji|thik hai|theek hai|sahi hai|bilkul|aamaa|aama|aam|sari|seri|houdu|howdu|avunu|sare|athe|sheri|perfect|great|looks good|sounds good|all good|that's right|thats right|हाँ|हां|जी हाँ|हाँ जी|ठीक है|ஆமா|ஆமாம்|சரி|ಹೌದು|అవును|അതെ|ശരി)";

const CONFIRM_ACTION =
  "(?:confirm(?:\\s+it)?|confirm\\s+and\\s+save|save(?:\\s+(?:it|this|that))?(?:\\s+(?:kar\\s*do|kar\\s*de|kar\\s*dijiye|kar\\s*dena|pannu|pannunga|pannungo|pannidu|panni\\s+vidu|maadi|madi|maadu|madu|cheyandi|cheyi|cheyyi|chey|cheyyu|cheyyoo|aakku))?|do\\s+it|go\\s+ahead(?:\\s+and\\s+save(?:\\s+it)?)?|kar\\s*do|kar\\s*de|kar\\s*dijiye|kar\\s*dena|bhej\\s*do|likh\\s*lo|note\\s+kar\\s*lo|daal\\s*do|pannu|pannunga|maadi|cheyandi|cheyyu|सेव\\s*कर\\s*दो|सेव\\s*कर\\s*दीजिए|कर\\s*दो|சேவ்\\s*பண்ணு(?:ங்க)?|ಸೇವ್\\s*ಮಾಡಿ|సేవ్\\s*చేయండి|സേവ്\\s*ചെയ്യൂ)";

const CONFIRM_RE = new RegExp(
  `^\\s*(?:(?:${CONFIRM_PREFIX})(?:[\\s,]+(?:please\\s+)?(?:${CONFIRM_ACTION}))?(?:[\\s,]+(?:please|ji|boss|sir))?|(?:please\\s+)?(?:${CONFIRM_ACTION})(?:[\\s,]+(?:please|ji|boss|sir))?|correct)[\\s.!?,]*$`,
  "i",
);

const DENY_PREFIX =
  "(?:no|nope|nah|nahi|nahin|illa|illai|vendaam|vendam|beda|vaddu|oddu|venda|नहीं|नही|இல்லை|வேண்டாம்|ಬೇಡ|వద్దు|വേണ്ട)";

const DENY_ACTION =
  "(?:cancel(?:\\s+(?:it|this|that))?(?:\\s+(?:kar\\s*do|kar\\s*de|pannu|pannunga|maadi|cheyandi|cheyyu))?|stop|don't(?:\\s+save(?:\\s+it)?)?|dont(?:\\s+save(?:\\s+it)?)?|do\\s+not\\s+save(?:\\s+it)?|abort|discard|never\\s*mind|forget\\s+it|leave\\s+it|skip\\s+it|drop\\s+it|mat\\s+(?:save\\s+)?karo|save\\s+mat\\s+karo|rehne\\s*do|rahne\\s*do|chhod\\s*do|chhodo|nahi\\s+chahiye|nahin\\s+chahiye|vidu|vidunga|bidi|रद्द(?:\\s*कर\\s*दो)?|रहने\\s*दो|छोड़ो|मत\\s*करो|सेव\\s*मत\\s*करो|ரத்து\\s*செய்|விடுங்க|ಬೇಡ\\s*ಬಿಡಿ|వద్దులే)";

const DENY_RE = new RegExp(
  `^\\s*(?:(?:${DENY_PREFIX})(?:[\\s,]+(?:thanks|thank\\s+you|${DENY_ACTION}))?|(?:please\\s+)?(?:${DENY_ACTION}))[\\s.!?,]*$`,
  "i",
);

const HELP_RE = /\b(help|what can you do|commands|madad|udhavi|sahaya|సహాయం|സഹായം)\b/i;

const GREETING_RE =
  /^\s*(hi|hello|hey|good morning|good afternoon|good evening|namaste|namaskar|vanakkam|namaskara|namaskaram|வணக்கம்|नमस्ते|नमस्कार|ನಮಸ್ಕಾರ|నమస్కారం|നമസ്കാരം)(?:\s+(?:karigan|there|everyone|sir|boss|ji))?[\s.!?,]*$/i;

const THANKS_RE =
  /^\s*(thanks|thank you|thankyou|thx|ty|shukriya|dhanyavaad|dhanyawad|nandri|dhanyavada|dhanyavaadalu|nanni|நன்றி|धन्यवाद|शुक्रिया|ಧನ್ಯವಾದ|ధన్యవాదాలు|നന്ദി|great|awesome|cool|nice|perfect|got it|okay thanks|ok thanks)(?:\s+(?:karigan|a lot|so much|very much))?[\s.!?,]*$/i;

const GENERAL_CHAT_RE =
  /^\s*(how are you|who are you|what is your name|what's your name|are you there|kaise ho|kaisi ho|eppadi irukka|eppadi irukkeenga|hegiddira|ela unnaru|sughamano)[\s.!?,]*$/i;

const STAGES = [
  "cutting", "stitching", "ironing", "embroidery", "finishing",
  "polishing", "assembly", "sanding", "carving",
  "brickwork", "plastering", "tiling", "foundation", "waterproofing",
  "primer", "painting", "texture", "putty",
  "framing", "floral", "lighting", "draping", "setup",
];

const PRODUCTS = [
  "silk blouse", "school uniforms", "school uniform", "dining table",
  "compound wall", "bathroom tiling", "first-floor painting", "first floor painting",
  "texture wall", "wedding stage", "onam floral décor", "onam floral decor", "floral decor",
  "kurta", "kurti", "blouse", "shirt", "pant", "trousers", "saree", "lehenga", "uniforms", "uniform",
  "table", "wardrobe", "chair", "bed", "cupboard", "door", "cabinet", "shelf",
  "wall", "tiling", "flooring", "roof",
  "painting", "ceiling", "exterior",
  "stage", "mandap", "backdrop", "decoration", "decor",
];

const MATERIALS = [
  "teak wood", "rosewood", "plywood and laminate", "plywood", "sheesham", "oak wood", "wood",
  "kanchipuram silk", "cotton twill", "cotton", "silk", "linen", "velvet", "chiffon", "georgette",
  "red brick and cement", "red brick", "cement", "ceramic tiles", "granite", "marble",
  "matte emulsion", "royal texture", "emulsion", "enamel", "distemper",
  "fresh jasmine and drape", "marigold and jasmine", "jasmine", "marigold", "drape", "flowers",
];

const MEASUREMENT_NAMES = ["chest", "length", "waist", "shoulder", "sleeve", "hip", "neck", "width", "height", "depth", "diameter", "thickness", "area"];

function normalizeUnit(raw?: string): MeasurementUnit | undefined {
  if (!raw) return undefined;
  const r = raw.toLowerCase().trim();
  if (/^(in|inch|inches|")$/.test(r)) return "in";
  if (/^(cm|cms|centimeter|centimeters|centimetre|centimetres)$/.test(r)) return "cm";
  if (/^(ft|foot|feet|')$/.test(r)) return "ft";
  if (/^(m|meter|meters|metre|metres)$/.test(r)) return "m";
  if (/^(mm|millimeter|millimeters|millimetre|millimetres)$/.test(r)) return "mm";
  return undefined;
}

function replaceNumberWords(text: string): string {
  let out = text;
  // Sort longest first so "thirty-eight" matches before "thirty"
  const keys = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    if (k.includes("_")) continue;
    const re = new RegExp(`\\b${k.replace("-", "[-\\s]")}\\b`, "gi");
    out = out.replace(re, String(NUMBER_WORDS[k]));
  }
  return out;
}

export function extractMeasurements(rawText: string): Measurement[] {
  const text = replaceNumberWords(rawText);
  const results: Measurement[] = [];
  const seen = new Set<string>();

  // Pattern A: "5 by 3 feet" / "5x3 ft"
  const byRe = /\b(\d+(?:\.\d+)?)\s*(?:by|x|×)\s*(\d+(?:\.\d+)?)\s*(in|inch|inches|cm|ft|foot|feet|m|mm)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = byRe.exec(text)) !== null) {
    const unit = normalizeUnit(m[3]);
    results.push({ name: "length", value: Number(m[1]), unit, raw: m[0] });
    results.push({ name: "width", value: Number(m[2]), unit, raw: m[0] });
    seen.add("length");
    seen.add("width");
  }

  // Pattern B: "38 chest", "38 inch chest", "42 in length"
  const namePattern = MEASUREMENT_NAMES.join("|");
  const numFirstRe = new RegExp(
    `\\b(\\d+(?:\\.\\d+)?)\\s*(in|inch|inches|cm|ft|foot|feet|m|mm)?\\s*(${namePattern})\\b`,
    "gi",
  );
  while ((m = numFirstRe.exec(text)) !== null) {
    const name = m[3].toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    results.push({
      name,
      value: Number(m[1]),
      unit: normalizeUnit(m[2]),
      raw: m[0],
    });
  }

  // Pattern C: "chest 38", "chest 38 inches", "length: 42 cm"
  const nameFirstRe = new RegExp(
    `\\b(${namePattern})\\s*(?:is|:|-)?\\s*(\\d+(?:\\.\\d+)?)\\s*(in|inch|inches|cm|ft|foot|feet|m|mm)?\\b`,
    "gi",
  );
  while ((m = nameFirstRe.exec(text)) !== null) {
    const name = m[1].toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    results.push({
      name,
      value: Number(m[2]),
      unit: normalizeUnit(m[3]),
      raw: m[0],
    });
  }

  return results;
}

function extractProduct(text: string): Slot<string> | undefined {
  const lower = text.toLowerCase();
  const sorted = [...PRODUCTS].sort((a, b) => b.length - a.length);
  for (const p of sorted) {
    const re = new RegExp(`\\b${p.replace(/[-\s]+/g, "[-\\s]+")}\\b`, "i");
    const m = lower.match(re);
    if (m) {
      return { value: p, raw: m[0], certain: true };
    }
  }
  return undefined;
}

function extractMaterial(text: string): Slot<string> | undefined {
  const lower = text.toLowerCase();
  const sorted = [...MATERIALS].sort((a, b) => b.length - a.length);
  for (const mat of sorted) {
    const re = new RegExp(`\\b${mat}\\b`, "i");
    const m = lower.match(re);
    if (m) {
      return { value: mat, raw: m[0], certain: true };
    }
  }
  return undefined;
}

function extractOrderCode(text: string): string | undefined {
  const m = text.match(/\b([A-Z]{2}-\d{3,5})\b/i);
  return m ? m[1].toUpperCase() : undefined;
}

function extractCustomer(text: string, ctx: WorkshopContext): Slot<string> | undefined {
  // 1. Check explicit patterns: "for <Name>", "<Name> oda", "<Name>'s", "<Name> ka/ki"
  const explicitPatterns = [
    /\bfor\s+([A-Z][a-zA-Z'.]+(?:\s+[A-Z][a-zA-Z'.]+)?)/,
    /\b([A-Za-z][a-zA-Z]+)\s+(?:oda|odaiya|ka|ki|ke|gadu|avara)\b/i,
    /\b([A-Z][a-zA-Z]+)'s\b/,
  ];

  const stopWords = new Set([
    "me", "today", "tomorrow", "friday", "thursday", "monday", "tuesday", "wednesday", "saturday", "sunday",
    "next", "this", "the", "new", "order", "cutting", "stitching", "polishing", "painting", "delivery",
    ...ctx.members.map((m) => m.name.toLowerCase()),
    ...ctx.teams.map((t) => t.name.toLowerCase()),
  ]);

  for (const re of explicitPatterns) {
    const m = text.match(re);
    if (m) {
      const candidate = m[1].trim();
      if (stopWords.has(candidate.toLowerCase())) continue;
      const matched = matchEntity(candidate, ctx.customers);
      if (matched) {
        return { value: matched.entity.name, raw: candidate, certain: matched.certain };
      }
      // New customer name spoken clearly
      return { value: candidate, raw: candidate, certain: true };
    }
  }

  // 2. Scan for any known customer in the utterance
  for (const cust of ctx.customers) {
    for (const alias of [cust.name, ...cust.aliases]) {
      if (alias.length < 3) continue;
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(text)) {
        return { value: cust.name, raw: alias, certain: true };
      }
    }
  }

  return undefined;
}

function resolveAssignee(rawName: string, ctx: WorkshopContext): Slot<string> {
  const trimmed = rawName.trim().replace(/[.,!?]+$/, "");
  // Prefer teams if "team" is mentioned or exact team match
  const teamMatch = matchEntity(trimmed, ctx.teams);
  if (teamMatch && (/team|டீம்|टीम|టీమ్/i.test(trimmed) || teamMatch.score >= 0.9)) {
    return { value: teamMatch.entity.name, raw: trimmed, certain: teamMatch.certain };
  }
  const memberMatch = matchEntity(trimmed, ctx.members);
  if (memberMatch) {
    return { value: memberMatch.entity.name, raw: trimmed, certain: memberMatch.certain };
  }
  if (teamMatch) {
    return { value: teamMatch.entity.name, raw: trimmed, certain: teamMatch.certain };
  }
  return { value: trimmed, raw: trimmed, certain: false };
}

function extractAssignments(text: string, ctx: WorkshopContext): Array<{ stage: string; assignee: Slot<string> }> {
  const results: Array<{ stage: string; assignee: Slot<string> }> = [];
  const stageGroup = STAGES.join("|");

  // Pattern 1: "give/assign <stage> to <Name>" or "<stage> to <Name>"
  const reTo = new RegExp(
    `(?:(?:give|assign|hand)\\s+)?(${stageGroup})\\s+(?:to|for)\\s+([A-Za-z][A-Za-z'’]+(?:\\s+team)?)`,
    "gi",
  );
  let m: RegExpExecArray | null;
  while ((m = reTo.exec(text)) !== null) {
    const stage = m[1].toLowerCase();
    const assignee = resolveAssignee(m[2], ctx);
    if (!results.some((r) => r.stage === stage)) {
      results.push({ stage, assignee });
    }
  }

  // Pattern 2: Indic postposition "<Name>-ku <stage> kudu" / "<Name> ko <stage> do" / "<Name>-ge <stage> kodi"
  const reIndic = new RegExp(
    `\\b([A-Za-z][A-Za-z'’]+)(?:-?(?:ku|kku|ge|ki|nu)|\\s+(?:ko|ku|ge|ki))\\s+(${stageGroup})\\s+(?:kudu|kodu|do|kodi|ivvu|kodukku|dedo)`,
    "gi",
  );
  while ((m = reIndic.exec(text)) !== null) {
    const stage = m[2].toLowerCase();
    const assignee = resolveAssignee(m[1], ctx);
    if (!results.some((r) => r.stage === stage)) {
      results.push({ stage, assignee });
    }
  }

  return results;
}

function detectStatusInClause(clause: string): TaskStatus | null {
  if (/\b(complete|completed|done|finished|ready|over|mudinjidhu|mudinjudhu|mudichuten|ho gaya|hogaya|khatam|aaytu|aytu|aipoyindi|kazhinju|முடிஞ்சுது|முடிந்தது|हो गया|ಆಯ್ತು|అయిపోయింది|കഴിഞ്ഞു)\b/i.test(clause)) {
    return "Completed";
  }
  if (/\b(in progress|started|working|ongoing|nadakkudhu|chal raha|nadeyuttide|jarugutundi|nadakkunnu)\b/i.test(clause)) {
    return "In Progress";
  }
  if (/\b(pending|still pending|not started|remaining|left|baaki|baki|innum|பாக்கி|बाकी|ಬಾಕಿ|బాకీ)\b/i.test(clause)) {
    return "Pending";
  }
  return null;
}

function detectStageInClause(clause: string): string | undefined {
  const lower = clause.toLowerCase();
  for (const s of STAGES) {
    if (new RegExp(`\\b${s}\\b`, "i").test(lower)) return s;
  }
  return undefined;
}

function isQuestionUtterance(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.endsWith("?")) return true;
  return /^(?:what(?:'s| is| are)?|who(?:'s| is| are)?|when(?:'s| is| are)?|where(?:'s| is| are)?|which|how(?:\s+many|\s+much|\s+far|\s+is|\s+are)?|is|are|was|were|has|have|does|do|did|tell me|can you tell|what about|how about|and what|enna|yaar|yaaru|eppo|kya|kaun|kab|kitne|yenu|yavaga|emi|evaru|eppudu|entha|aaru)\b/i.test(
    trimmed,
  );
}

function hasFollowupPronoun(text: string): boolean {
  return /\b(it|its|that|this|that one|this one|first one|second one|third one|fourth one|fifth one|1st|2nd|3rd|4th|5th|her|his|their|the order|that order|this order|same one|usko|uska|uski|adha|athu|idhu)\b/i.test(
    text,
  );
}

function resolveOrderCodeFromHistory(text: string, history?: ConversationTurn[]): string | undefined {
  if (!history || history.length === 0) return undefined;
  let latestCodes: string[] | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    const codes = history[i].orderCodes;
    if (codes && codes.length > 0) {
      latestCodes = codes;
      break;
    }
  }
  if (!latestCodes || latestCodes.length === 0) return undefined;

  if (/\b(first|1st|one)\b/i.test(text) && latestCodes[0]) return latestCodes[0];
  if (/\b(second|2nd|two)\b/i.test(text) && latestCodes[1]) return latestCodes[1];
  if (/\b(third|3rd|three)\b/i.test(text) && latestCodes[2]) return latestCodes[2];
  if (/\b(fourth|4th|four)\b/i.test(text) && latestCodes[3]) return latestCodes[3];
  if (/\b(fifth|5th|five)\b/i.test(text) && latestCodes[4]) return latestCodes[4];
  return latestCodes[0];
}

function extractMentionedMember(text: string, ctx: WorkshopContext): string | undefined {
  for (const mem of ctx.members) {
    for (const alias of [mem.name, ...mem.aliases]) {
      if (alias.length < 2) continue;
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(text)) return mem.name;
    }
  }
  for (const tm of ctx.teams) {
    for (const alias of [tm.name, ...tm.aliases]) {
      if (alias.length < 2) continue;
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(text)) return tm.name;
    }
  }
  return undefined;
}

function extractOrderRef(text: string, ctx: WorkshopContext, history?: ConversationTurn[]): OrderRef {
  const code = extractOrderCode(text);
  const customer = extractCustomer(text, ctx)?.value;
  const product = extractProduct(text)?.value;
  const resolvedCode =
    code ?? (!customer && !product ? resolveOrderCodeFromHistory(text, history) : undefined);
  return { code: resolvedCode, customer, product, raw: text };
}

function detectWorkshopQuestion(
  text: string,
  ctx: WorkshopContext,
  history?: ConversationTurn[],
): Intent | null {
  const hasCreateVerb = /\b(new|create|add|book|order|pudhu|puthu|naya|hosa|kotha|puthiya|use panni)\b/i.test(text);
  if (hasCreateVerb && !isQuestionUtterance(text)) return null;
  // If the utterance specifies numeric measurements (e.g. "38 chest, 42 length"), it's an order or correction, not a question
  if (extractMeasurements(text).length > 0) return null;

  const questionLike = isQuestionUtterance(text);
  const inquiryCue =
    questionLike ||
    /^(?:and\s+)?(?:what|how)\s+about\b/i.test(text) ||
    /\b(tell me|more details|details|info|information|phone|mobile|number|contact|who is|who's|when is|when's|how many|how far|list\s+(?:workers|members|team))\b/i.test(
      text,
    );
  if (!inquiryCue) return null;

  const code = extractOrderCode(text);
  const customer = extractCustomer(text, ctx)?.value;
  const product = extractProduct(text)?.value;
  const member = extractMentionedMember(text, ctx);
  const historyCode = !code && !customer && !product ? resolveOrderCodeFromHistory(text, history) : undefined;
  const target: OrderRef | undefined =
    code || customer || product || historyCode
      ? { code: code ?? historyCode, customer, product, raw: text }
      : undefined;

  // Team / roster / who is free
  if (
    /\b(who(?:'s| is| are)?\s+(?:on\s+(?:my|the)\s+team|in\s+(?:my|the)\s+(?:team|workshop)|works?\s+here|available|free)|(?:my|the)\s+(?:team|workers|staff|roster)|list\s+(?:workers|members|team))\b/i.test(
      text,
    )
  ) {
    return { kind: "chat", topic: "workshop_qa", aspect: "team" };
  }

  // Customer phone / contact
  if (/\b(phone|mobile|number|contact|call)\b/i.test(text) && (customer || target?.code)) {
    return { kind: "chat", topic: "workshop_qa", aspect: "customer_phone", target, who: customer };
  }

  // Worker workload ("how many tasks does Ramesh have", "what is Ramesh working on", "what about Ramesh")
  if (
    member &&
    /\b(how many|what(?:'s| is| are)?|tasks?|orders?|work|working on|assigned|busy|free|load|workload|what about|how about)\b/i.test(
      text,
    ) &&
    !/\b(assign|give|hand|allot)\b/i.test(text)
  ) {
    return { kind: "chat", topic: "workshop_qa", aspect: "workload", who: member };
  }

  // Specific aspects of an order (direct or follow-up)
  let aspect: ChatAspect | undefined;
  if (/\b(measurements?|size|sizes|dimensions?|chest|length|waist|width|height|how big)\b/i.test(text)) {
    aspect = "measurements";
  } else if (/\b(when\b.*(?:due|ready|deliver|deadline)|due date|deadline|delivery date|by when)\b/i.test(text)) {
    aspect = "due_date";
  } else if (/\b(who(?:'s| is| are)?\s+(?:working|assigned|doing|handling)|assigned to|assignee)\b/i.test(text)) {
    aspect = "assignee";
  } else if (/\b(materials?|fabric|cloth|wood|made of|what kind of)\b/i.test(text)) {
    aspect = "materials";
  } else if (/\b(stages?|tasks?|steps?|progress|status|how far|is .* (?:done|ready|complete|completed|finished|pending))\b/i.test(text)) {
    aspect = "status";
  } else if (
    /\b(what about|how about|tell me more|more details|details|info|information|about (?:it|that|this|the (?:first|second|third|fourth|fifth)))\b/i.test(
      text,
    )
  ) {
    aspect = "details";
  }

  if (aspect && (target || hasFollowupPronoun(text))) {
    return { kind: "chat", topic: "workshop_qa", aspect, target };
  }

  // Generic "what about <Customer>?" or "what about the second one?"
  if (/^(?:and\s+)?(?:what|how)\s+about\b/i.test(text) && target) {
    return { kind: "chat", topic: "workshop_qa", aspect: "details", target };
  }

  return null;
}

const OUT_OF_SCOPE_PATTERNS: Array<{ topic: string; re: RegExp }> = [
  {
    topic: "weather",
    re: /\b(weather|forecast|temperature|rain|raining|rainfall|climate|humidity|monsoon|mausam|barish|baarish|mazhai|vaanilai|havamana|vaatavaranam|kalavastha)\b|வானிலை|மழை|मौसम|बारिश|ಹವಾಮಾನ|వాతావరణం|കാലാവസ്ഥ/i,
  },
  {
    topic: "entertainment",
    re: /\b(joke|jokes|funny|riddle|poem|poetry|story|stories|sing|song|songs|music|movie|movies|film|netflix|youtube|cricket|ipl|football|match\s+score|world\s+cup|comedy|shayari|chutkula|paattu|kathai)\b|चुटकुला|कविता|गाना|கதை|பாட்டு|ஜோக்/i,
  },
  {
    topic: "food_or_travel",
    re: /\b(pizza|burger|biryani|coffee|tea|restaurant|swiggy|zomato|uber|ola|cab|taxi|flight|flights|train\s+ticket|bus\s+ticket|hotel|recipe|cook|cooking|food\s+delivery|amazon|flipkart|recharge)\b/i,
  },
  {
    topic: "news_or_finance",
    re: /\b(news|headlines|politics|election|prime\s+minister|president|stock\s+market|share\s+price|nifty|sensex|bitcoin|crypto|gold\s+rate|petrol\s+price|diesel\s+price|bank\s+balance|loan|tax\s+return|mutual\s+fund)\b|समाचार|செய்தி/i,
  },
  {
    topic: "general_knowledge",
    re: /\b(who\s+is|who\s+was|what\s+is\s+the\s+capital|wikipedia|calculate|math|equation|solve\s+\d|python|javascript|typescript|coding|write\s+(?:a\s+)?(?:code|program|essay|email|letter)|meaning\s+of\s+life|are\s+you\s+human|who\s+made\s+you)\b/i,
  },
  {
    topic: "medical_or_legal",
    re: /\b(headache|fever|cough|cold|medicine|doctor|hospital|symptom|symptoms|lawyer|legal\s+advice|court\s+case)\b/i,
  },
];

function hasWorkshopSignal(text: string, ctx: WorkshopContext): boolean {
  if (extractOrderCode(text)) return true;
  if (extractProduct(text)) return true;
  if (extractMaterial(text)) return true;
  if (detectStageInClause(text)) return true;
  if (extractMeasurements(text).length > 0) return true;
  if (/\b(task|tasks|job|jobs|workshop|customer|worker|workers|team|staff|roster|assigned|working on|delivery|deliveries|measurements?|due|tailor|carpenter|mason|painter|decorator|ஆர்டர்|வேலை|ऑर्डर|काम|ಆರ್ಡರ್|ಕೆಲಸ|ఆర్డర్|పని|ഓർഡർ|ജോലി)\b/i.test(text)) {
    return true;
  }
  for (const cust of ctx.customers) {
    for (const alias of [cust.name, ...cust.aliases]) {
      if (alias.length >= 3 && new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
        return true;
      }
    }
  }
  for (const mem of ctx.members) {
    for (const alias of [mem.name, ...mem.aliases]) {
      if (alias.length >= 3 && new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
        return true;
      }
    }
  }
  return false;
}

function detectOutOfScope(text: string, ctx: WorkshopContext): string | null {
  if (hasWorkshopSignal(text, ctx)) return null;
  for (const { topic, re } of OUT_OF_SCOPE_PATTERNS) {
    if (re.test(text)) return topic;
  }
  return null;
}

export function parseWithRules(
  rawText: string,
  ctx: WorkshopContext,
  now: Date = new Date(),
  history?: ConversationTurn[],
  hasPendingAction = false,
): Intent {
  const text = rawText.trim();
  if (!text) return { kind: "unknown", raw: rawText };

  // 1. Language switch
  const switchLang = detectLanguageSwitch(text);
  if (switchLang) {
    return { kind: "switch_language", language: switchLang };
  }

  // 2. Confirm / Deny (short & natural code-mixed replies)
  // When no pending action exists, treat standalone praise like "great"/"perfect" as thanks rather than confirm.
  if (!hasPendingAction && /^\s*(great|awesome|cool|nice|perfect)[\s.!?,]*$/i.test(text)) {
    return { kind: "chat", topic: "thanks" };
  }
  if (CONFIRM_RE.test(text)) return { kind: "confirm" };
  if (DENY_RE.test(text)) return { kind: "deny" };

  // 3. Help
  if (HELP_RE.test(text)) return { kind: "help" };

  // 3b. Conversational greetings, thanks, and general small-talk
  if (GREETING_RE.test(text)) return { kind: "chat", topic: "greeting" };
  if (THANKS_RE.test(text)) return { kind: "chat", topic: "thanks" };
  if (GENERAL_CHAT_RE.test(text)) return { kind: "chat", topic: "general" };

  // 4. Out-of-scope check (before correction/progress/create_order to avoid false positives)
  const outOfScopeTopic = detectOutOfScope(text, ctx);
  if (outOfScopeTopic) {
    return { kind: "out_of_scope", raw: rawText, topic: outOfScopeTopic };
  }

  // 5. Correction (explicit "no, ..." / "change ..." / Hinglish "... kar do" or standalone unit reply)
  if (/^\s*(?:in|inch|inches|cm|centimeters?|centimetres?|ft|foot|feet|m|meters?|metres?|mm)\s*$/i.test(text)) {
    const unit = normalizeUnit(text);
    if (unit) return { kind: "correction", raw: text, patch: { unit } };
  }
  const hasCorrectionCue =
    /^(?:no|nahi|nahin|illa|change|make it|actually|correct|badal|update)\b/i.test(text) ||
    (hasPendingAction &&
      /\b(?:kar\s*do|kar\s*de|kardo|karde|pannu|pannunga|maadi|cheyandi|instead|rakh\s*do)\b/i.test(text));
  if (hasCorrectionCue) {
    const measurements = extractMeasurements(text);
    const due = resolveDateExpr(text, now) ?? undefined;
    const mat = extractMaterial(text)?.value;
    const cust = extractCustomer(text, ctx)?.value;
    const prod = extractProduct(text)?.value;
    const assignee = extractMentionedMember(text, ctx);
    const stage = detectStageInClause(text);
    const unitMatch = text.match(/\b(in|inch|inches|cm|ft|foot|feet|m|mm)\b/i);
    const unit = normalizeUnit(unitMatch?.[1]);
    const qtyMatch = replaceNumberWords(text).match(/\b(\d+)\s*(?:pieces?|pcs|sets?|units?|kurtas?|blouses?|shirts?|tables?|chairs?)?\b/i);
    const quantity =
      measurements.length === 0 && !due && qtyMatch && /\b(pieces?|pcs|sets?|quantity|qty|make it \d+)\b/i.test(text)
        ? Number(qtyMatch[1])
        : undefined;
    if (measurements.length > 0 || due || mat || cust || prod || assignee || stage || unit || quantity) {
      return {
        kind: "correction",
        raw: text,
        patch: {
          measurements: measurements.length > 0 ? measurements : undefined,
          due,
          materials: mat,
          customer: cust,
          product: prod,
          assignee,
          stage,
          unit,
          quantity,
        },
      };
    }
  }

  // 6. Summary queries
  if (/\b(summary|report|overview|status report|hisab|vivaram|வரவு|சம்மரி|सारांश|समरी|ವಿವರ|సారాంశం|സംഗ്രഹം)\b/i.test(text)) {
    const period: "today" | "week" = /\b(week|weekly|vaara|vaaram|hafta|hafte|vaara|వారం|ആഴ്ച)\b/i.test(text)
      ? "week"
      : "today";
    let worker: string | undefined;
    for (const mem of ctx.members) {
      if (new RegExp(`\\b${mem.name}\\b`, "i").test(text)) {
        worker = mem.name;
        break;
      }
    }
    return { kind: "summary", period, worker };
  }

  // 7. Deliver intent (skip if user is asking a question like "when is it delivered?")
  const questionLike = isQuestionUtterance(text);
  if (
    !questionLike &&
    /\b(deliver|delivered|mark.*delivered|handed over|koduthachu|de diya)\b/i.test(text) &&
    !/\b(delivery\s+(?:by|on|next|today|tomorrow|friday|thursday|monday|tuesday|wednesday|saturday|sunday)|deliveries)\b/i.test(
      text,
    )
  ) {
    return { kind: "deliver", target: extractOrderRef(text, ctx, history) };
  }

  // 8. Queries: my_tasks, deliveries, urgent, overdue, pending, order_lookup
  if (
    /(?:what(?:'s| is)?\s+(?:next|my\s+(?:work|task|tasks|job))|my\s+(?:tasks?|work|jobs?)|enakku.*(?:velai|work|task)|எனக்கு.*வேலை|mera.*(?:kaam|work)|मेरा.*काम|nanage.*kelasa|naaku.*pani|enikku.*joli)/i.test(
      text,
    )
  ) {
    const period: Period = /\b(week|vaara|hafta)\b/i.test(text)
      ? "week"
      : /\b(tomorrow|naalai|kal|nale|repu|naale)\b/i.test(text)
        ? "tomorrow"
        : "today";
    return { kind: "query", scope: "my_tasks", period };
  }

  if (/\b(overdue|late|delayed|pending past due)\b/i.test(text)) {
    return { kind: "query", scope: "overdue" };
  }

  if (/\b(urgent|priority|rush|asap|avasarama|zaroori)\b/i.test(text) && !/\b(new|create|pudhu|naya)\b/i.test(text)) {
    return { kind: "query", scope: "urgent" };
  }

  if (/\b(deliveries|due today|due tomorrow|due this week|going out)\b/i.test(text)) {
    const period: Period = /\b(week)\b/i.test(text)
      ? "week"
      : /\b(tomorrow)\b/i.test(text)
        ? "tomorrow"
        : "today";
    return { kind: "query", scope: "deliveries", period };
  }

  // 8b. Conversational / follow-up workshop Q&A (check before generic show/find & before progress/create)
  const qaIntent = detectWorkshopQuestion(text, ctx, history);
  if (qaIntent) {
    return qaIntent;
  }

  if (/\b(show|find|check|list|search|status of|what happened to)\b/i.test(text)) {
    if (/\b(pending|open|baaki)\b/i.test(text)) {
      return { kind: "query", scope: "pending" };
    }
    const cust = extractCustomer(text, ctx)?.value;
    const prod = extractProduct(text)?.value;
    const code = extractOrderCode(text);
    if (cust || prod || code) {
      return {
        kind: "query",
        scope: "order_lookup",
        search: code ?? cust ?? prod,
      };
    }
  }

  // 9. Progress updates (check before create_order because progress mentions products/stages; skip questions)
  const clauses = text.split(/[.!?\n;]+|\band\b/i).map((c) => c.trim()).filter(Boolean);
  const progressUpdates: Array<{ target: OrderRef; stage?: string; status: TaskStatus }> = [];
  const globalRef = extractOrderRef(text, ctx, history);
  if (!questionLike) {
    for (const clause of clauses) {
      const status = detectStatusInClause(clause);
      if (!status) continue;
      const stage = detectStageInClause(clause);
      const clauseRef = extractOrderRef(clause, ctx);
      progressUpdates.push({
        target: {
          code: clauseRef.code ?? globalRef.code,
          customer: clauseRef.customer ?? globalRef.customer,
          product: clauseRef.product ?? globalRef.product,
          raw: clause,
        },
        stage,
        status,
      });
    }
  }
  const hasCreateVerb = /\b(new|create|add|book|order|pudhu|puthu|naya|hosa|kotha|puthiya|use panni)\b/i.test(text);
  if (progressUpdates.length > 0 && !hasCreateVerb) {
    return { kind: "update_progress", updates: progressUpdates };
  }

  // 10. Standalone assign_work (when NOT creating a new order)
  const isAssignOnly =
    !questionLike &&
    /\b(assign|give|hand over|allot|kudu|kodu|kodi|ivvu|kodukku)\b/i.test(text) &&
    !hasCreateVerb;
  if (isAssignOnly) {
    const assignments = extractAssignments(text, ctx);
    const due = resolveDateExpr(text, now);
    if (assignments.length > 0) {
      return {
        kind: "assign_work",
        target: extractOrderRef(text, ctx, history),
        stage: assignments[0].stage,
        assignee: assignments[0].assignee,
        due: due ? { value: due, raw: due.raw, certain: !due.ambiguous } : undefined,
      };
    }
    // Generic "Assign <target> to <Name/Team> [for <date>]"
    const assignMatch = text.match(/\b(?:assign|give)\s+(.+?)\s+to\s+([A-Za-z][A-Za-z'’]+(?:\s+team)?)(?:\s+(?:for|by|on)\b|$|[.,!?])/i);
    if (assignMatch) {
      const targetStr = assignMatch[1];
      const assignee = resolveAssignee(assignMatch[2], ctx);
      const stage = detectStageInClause(targetStr);
      return {
        kind: "assign_work",
        target: extractOrderRef(targetStr, ctx, history),
        stage,
        assignee,
        due: due ? { value: due, raw: due.raw, certain: !due.ambiguous } : undefined,
      };
    }
  }

  // 11. Create order (skip pure questions)
  if (!questionLike) {
    const product = extractProduct(text);
    const customer = extractCustomer(text, ctx);
    const measurements = extractMeasurements(text);
    const materials = extractMaterial(text);
    const due = resolveDateExpr(text, now);
    const assignments = extractAssignments(text, ctx);

    const hasExplicitOrderWord = /\b(order|orders|ஆர்டர்|ऑर्डर|ಆರ್ಡರ್|ఆర్డర్|ഓർഡർ)\b/i.test(text);
    const hasOrderSignal = Boolean(
      product || customer || measurements.length > 0 || materials || due || assignments.length > 0,
    );

    if ((hasCreateVerb && (hasOrderSignal || hasExplicitOrderWord)) || (product && (customer || measurements.length > 0 || materials || due))) {
      const normText = replaceNumberWords(text);
      const specs: Record<string, string> = {};
      const seatsMatch = normText.match(/\b(\d+)\s*[- ]?seat(?:s|er)?\b/i);
      if (seatsMatch) specs.seats = `${seatsMatch[1]}-seater`;

      let quantity: Slot<number> | undefined;
      const qtyMatch = normText.match(/\b(?:qty|quantity|×|x)\s*(\d+)\b|\b(\d+)\s+(?:pieces?|pcs|sets?|uniforms?|shirts?|kurtas?|blouses?|chairs?)\b/i);
      if (qtyMatch) {
        const num = Number(qtyMatch[1] ?? qtyMatch[2]);
        if (num > 0) quantity = { value: num, raw: qtyMatch[0], certain: true };
      }

      return {
        kind: "create_order",
        customer,
        product,
        trade: ctx.trade,
        quantity,
        measurements,
        materials,
        specs,
        due: due ? { value: due, raw: due.raw, certain: !due.ambiguous } : undefined,
        assignments,
      };
    }
  }

  return { kind: "unknown", raw: rawText };
}
