import { resolveDateExpr } from "./dates";
import { detectLanguageSwitch } from "./language";
import { matchEntity } from "./phonetics";
import type {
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

const CONFIRM_RE =
  /^\s*(yes|yeah|yep|yup|ok|okay|sure|confirm|save|save it|do it|go ahead|haan|ha|ji|thik hai|theek hai|sahi hai|aamaa|aama|aam|sari|seri|houdu|howdu|avunu|sare|athe|sheri|हाँ|हां|ठीक है|ஆமா|ஆமாம்|சரி|ಹೌದು|అవును|അതെ|ശരി)[\s.!?,]*$/i;

const DENY_RE =
  /^\s*(no|nope|cancel|stop|don't|dont|abort|discard|nahi|nahin|mat karo|illa|illai|vendaam|vendam|beda|vaddu|oddu|venda|नहीं|नही|रद्द|இல்லை|வேண்டாம்|ಬೇಡ|వద్దు|വേണ്ട)[\s.!?,]*$/i;

const HELP_RE = /\b(help|what can you do|commands|madad|udhavi|sahaya|సహాయం|സഹായം)\b/i;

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

function extractOrderRef(text: string, ctx: WorkshopContext): OrderRef {
  const code = extractOrderCode(text);
  const customer = extractCustomer(text, ctx)?.value;
  const product = extractProduct(text)?.value;
  return { code, customer, product, raw: text };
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
  if (/\b(task|tasks|job|jobs|workshop|customer|worker|tailor|carpenter|mason|painter|decorator|ஆர்டர்|வேலை|ऑर्डर|काम|ಆರ್ಡರ್|ಕೆಲಸ|ఆర్డర్|పని|ഓർഡർ|ജോലി)\b/i.test(text)) {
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
): Intent {
  const text = rawText.trim();
  if (!text) return { kind: "unknown", raw: rawText };

  // 1. Language switch
  const switchLang = detectLanguageSwitch(text);
  if (switchLang) {
    return { kind: "switch_language", language: switchLang };
  }

  // 2. Confirm / Deny (short replies)
  if (CONFIRM_RE.test(text)) return { kind: "confirm" };
  if (DENY_RE.test(text)) return { kind: "deny" };

  // 3. Help
  if (HELP_RE.test(text)) return { kind: "help" };

  // 4. Out-of-scope check (before correction/progress/create_order to avoid false positives)
  const outOfScopeTopic = detectOutOfScope(text, ctx);
  if (outOfScopeTopic) {
    return { kind: "out_of_scope", raw: rawText, topic: outOfScopeTopic };
  }

  // 5. Correction (explicit "no, ..." or "change ..." or standalone unit reply "inches"/"cm"/"feet")
  if (/^\s*(?:in|inch|inches|cm|centimeters?|centimetres?|ft|foot|feet|m|meters?|metres?|mm)\s*$/i.test(text)) {
    const unit = normalizeUnit(text);
    if (unit) return { kind: "correction", raw: text, patch: { unit } };
  }
  if (/^(?:no|nahi|illa|change|make it|actually|correct)\b/i.test(text)) {
    const measurements = extractMeasurements(text);
    const due = resolveDateExpr(text, now) ?? undefined;
    const mat = extractMaterial(text)?.value;
    const cust = extractCustomer(text, ctx)?.value;
    const unitMatch = text.match(/\b(in|inch|inches|cm|ft|foot|feet|m|mm)\b/i);
    const unit = normalizeUnit(unitMatch?.[1]);
    if (measurements.length > 0 || due || mat || cust || unit) {
      return {
        kind: "correction",
        raw: text,
        patch: {
          measurements: measurements.length > 0 ? measurements : undefined,
          due,
          materials: mat,
          customer: cust,
          unit,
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

  // 7. Deliver intent
  if (/\b(deliver|delivered|mark.*delivered|handed over|koduthachu|de diya)\b/i.test(text) && !/\b(delivery\s+(?:by|on|next|today|tomorrow|friday|thursday|monday|tuesday|wednesday|saturday|sunday)|deliveries)\b/i.test(text)) {
    return { kind: "deliver", target: extractOrderRef(text, ctx) };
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

  // 9. Progress updates (check before create_order because progress mentions products/stages)
  const clauses = text.split(/[.!?\n;]+|\band\b/i).map((c) => c.trim()).filter(Boolean);
  const progressUpdates: Array<{ target: OrderRef; stage?: string; status: TaskStatus }> = [];
  const globalRef = extractOrderRef(text, ctx);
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
  const hasCreateVerb = /\b(new|create|add|book|order|pudhu|puthu|naya|hosa|kotha|puthiya|use panni)\b/i.test(text);
  if (progressUpdates.length > 0 && !hasCreateVerb) {
    return { kind: "update_progress", updates: progressUpdates };
  }

  // 10. Standalone assign_work (when NOT creating a new order)
  const isAssignOnly =
    /\b(assign|give|hand over|allot|kudu|kodu|kodi|ivvu|kodukku)\b/i.test(text) && !hasCreateVerb;
  if (isAssignOnly) {
    const assignments = extractAssignments(text, ctx);
    const due = resolveDateExpr(text, now);
    if (assignments.length > 0) {
      return {
        kind: "assign_work",
        target: extractOrderRef(text, ctx),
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
        target: extractOrderRef(targetStr, ctx),
        stage,
        assignee,
        due: due ? { value: due, raw: due.raw, certain: !due.ambiguous } : undefined,
      };
    }
  }

  // 11. Create order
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

  return { kind: "unknown", raw: rawText };
}
