import { GoogleGenAI } from "@google/genai";
import { DEFAULT_TIMEZONE, getTodayIso } from "./dates";
import { IntentSchema, type Intent, type WorkshopContext } from "./types";
import { parseWithRules } from "./ruleParser";

const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 8000);

export function isGeminiEnabled(): boolean {
  return !!process.env.GEMINI_API_KEY?.trim();
}

export const geminiEnabled = isGeminiEnabled();

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: key });
  }
  return geminiClient;
}

const INTENT_SCHEMA_GUIDE = `JSON SCHEMA BY KIND:
1) create_order:
   {"kind":"create_order","customer":{"value":"string","raw":"string","certain":true},"product":{"value":"string","raw":"string","certain":true},"quantity":{"value":1,"raw":"1","certain":true},"materials":{"value":"string","raw":"string","certain":true},"measurements":[{"name":"chest","value":38,"unit":"in","raw":"38 chest"}],"specs":{},"due":{"value":{"isoDate":"YYYY-MM-DD","raw":"Thursday"},"raw":"Thursday","certain":true},"assignments":[{"stage":"cutting","assignee":{"value":"Ramesh","raw":"Ramesh","certain":true}}]}
   (Omit optional fields if not spoken. Omit "unit" on measurements if no unit was spoken.)
2) assign_work:
   {"kind":"assign_work","target":{"code":"ORD-101","customer":"Kavitha","product":"kurta","raw":"..."},"stage":"stitching","assignee":{"value":"Imran","raw":"Imran","certain":true},"due":{"value":{"isoDate":"YYYY-MM-DD","raw":"..."},"raw":"...","certain":true}}
3) query:
   {"kind":"query","scope":"my_tasks|deliveries|urgent|pending|overdue|order_lookup","period":"today|tomorrow|week|all","who":"optional","search":"optional"}
4) update_progress:
   {"kind":"update_progress","updates":[{"target":{"code":"...","customer":"...","product":"...","raw":"..."},"stage":"cutting","status":"Pending|In Progress|Completed"}]}
5) summary:
   {"kind":"summary","period":"today|week","worker":"optional"}
6) deliver:
   {"kind":"deliver","target":{"code":"...","customer":"...","product":"...","raw":"..."}}
7) switch_language:
   {"kind":"switch_language","language":"en|hi|ta|kn|te|ml"}
8) confirm: {"kind":"confirm"}
9) deny: {"kind":"deny"}
10) correction:
   {"kind":"correction","raw":"original text","patch":{"customer":"...","product":"...","quantity":2,"materials":"...","due":{"isoDate":"YYYY-MM-DD","raw":"..."},"unit":"in|cm|ft|m|mm","measurements":[{"name":"chest","value":40,"unit":"in","raw":"40"}],"assignee":"...","stage":"..."}}
11) help: {"kind":"help"}
12) out_of_scope: {"kind":"out_of_scope","raw":"original text","topic":"optional short topic e.g. weather, joke, trivia, food_delivery"}
13) unknown: {"kind":"unknown","raw":"original text"}`;

export async function parseUtterance(
  text: string,
  ctx: WorkshopContext,
  options?: { now?: Date; pendingSummary?: string | null; skipGemini?: boolean; timeZone?: string },
): Promise<{ intent: Intent; engine: "gemini" | "rules"; fallbackReason?: string }> {
  const now = options?.now ?? new Date();
  const timeZone = options?.timeZone ?? DEFAULT_TIMEZONE;
  const client = options?.skipGemini ? null : getGeminiClient();

  if (!client) {
    return { intent: parseWithRules(text, ctx, now), engine: "rules" };
  }

  try {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
    const todayIso = getTodayIso(now, timeZone);
    const systemPrompt = [
      "You are the NLU intent extractor for Karigan, a voice assistant for Indian artisan workshops.",
      `Today's date (${timeZone}): ${todayIso}. Trade: ${ctx.trade}. Default unit: ${ctx.defaultUnit}.`,
      `Members: ${ctx.members.map((m) => `${m.name} (${m.role})`).join(", ")}.`,
      `Teams: ${ctx.teams.map((t) => t.name).join(", ") || "none"}.`,
      `Known customers: ${ctx.customers.map((c) => c.name).join(", ") || "none"}.`,
      ctx.openOrders?.length
        ? `Open orders: ${ctx.openOrders.map((o) => `${o.code} (${o.customer}'s ${o.product}, ${o.status})`).join("; ")}.`
        : "",
      options?.pendingSummary ? `Pending action awaiting confirmation: ${options.pendingSummary}` : "",
      "RULES:",
      "- Return ONLY valid JSON matching one of the schemas below.",
      "- Keep raw spoken values. Mark anything uncertain as certain:false.",
      "- NEVER invent measurement units, dates, or names that were not spoken.",
      "- If a bare number is given for a measurement without a unit (e.g. '38 chest'), omit 'unit'.",
      "- Allowed units: in, cm, ft, m, mm. Allowed languages: en, hi, ta, kn, te, ml.",
      "- Karigan ONLY handles artisan workshop tasks: creating/looking up workshop orders, assigning work, checking tasks/deliveries, updating progress, marking deliveries, workshop summaries, switching language, confirming/cancelling/correcting pending actions, and help.",
      "- If the user asks about anything unrelated to workshop operations (e.g., weather, jokes, news, sports, movies, music, recipes, general trivia, math, coding, ordering food/cabs/flights/shopping, medical/legal/financial advice), return {\"kind\":\"out_of_scope\",\"raw\":\"...\",\"topic\":\"...\"}. NEVER force an out-of-scope request into create_order, query, or update_progress.",
      INTENT_SCHEMA_GUIDE,
    ]
      .filter(Boolean)
      .join("\n");

    const response = await Promise.race([
      client.models.generateContent({
        model,
        contents: text,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          temperature: 0,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Gemini timeout after ${GEMINI_TIMEOUT_MS}ms`)), GEMINI_TIMEOUT_MS),
      ),
    ]);

    const rawJson = response.text?.trim();
    if (!rawJson) throw new Error("Empty Gemini response");
    const parsed = JSON.parse(rawJson);
    const validated = IntentSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error(`Gemini JSON failed IntentSchema validation: ${validated.error.issues[0]?.message ?? "invalid"}`);
    }
    return { intent: validated.data, engine: "gemini" };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown_gemini_error";
    console.warn(JSON.stringify({ level: "warn", component: "nlu.gemini", event: "fallback_to_rules", reason }));
    return { intent: parseWithRules(text, ctx, now), engine: "rules", fallbackReason: reason };
  }
}
