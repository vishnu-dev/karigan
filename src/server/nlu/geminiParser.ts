import { GoogleGenAI } from "@google/genai";
import { LANG_LABELS } from "@/shared/types";
import { DEFAULT_TIMEZONE, getTodayIso } from "./dates";
import { IntentSchema, type ConversationTurn, type Intent, type OpenOrderContext, type WorkshopContext } from "./types";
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
11) chat:
   {"kind":"chat","topic":"greeting|thanks|general|workshop_qa","reply":"concise grounded reply in user's preferred language","target":{"code":"...","customer":"...","product":"..."},"who":"optional worker/customer name","aspect":"measurements|due_date|status|assignee|tasks|materials|customer_phone|team|workload|details"}
   (Use "chat" for greetings, thanks, general conversation, AND specific or follow-up questions about orders, measurements, due dates, assignees, materials, phone numbers, team members, or workloads. Omit target/who/aspect if not applicable.)
12) help: {"kind":"help"}
13) out_of_scope: {"kind":"out_of_scope","raw":"original text","topic":"optional short topic e.g. weather, joke, trivia, food_delivery"}
14) unknown: {"kind":"unknown","raw":"original text"}`;

function formatOrderForPrompt(o: OpenOrderContext): string {
  const parts: string[] = [`${o.code} (${o.customer}'s ${o.product}, status: ${o.status}`];
  if (o.quantity && o.quantity > 1) parts.push(`qty: ${o.quantity}`);
  if (o.dueDate) parts.push(`due: ${o.dueDate}`);
  if (o.materials) parts.push(`materials: ${o.materials}`);
  if (o.measurements && o.measurements.length > 0) {
    const mStr = o.measurements.map((m) => `${m.name} ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(", ");
    parts.push(`measurements: ${mStr}`);
  }
  if (o.tasks && o.tasks.length > 0) {
    const tStr = o.tasks.map((tk) => `${tk.stage}=${tk.assignee ?? "Unassigned"} [${tk.status}]`).join(", ");
    parts.push(`tasks: ${tStr}`);
  }
  return parts.join(", ") + ")";
}

export async function parseUtterance(
  text: string,
  ctx: WorkshopContext,
  options?: {
    now?: Date;
    pendingSummary?: string | null;
    skipGemini?: boolean;
    timeZone?: string;
    history?: ConversationTurn[];
    speaker?: { name: string; role: "leader" | "worker" };
  },
): Promise<{ intent: Intent; engine: "gemini" | "rules"; fallbackReason?: string }> {
  const now = options?.now ?? new Date();
  const timeZone = options?.timeZone ?? DEFAULT_TIMEZONE;
  const history = options?.history ?? [];
  const client = options?.skipGemini ? null : getGeminiClient();

  if (!client) {
    return { intent: parseWithRules(text, ctx, now, history), engine: "rules" };
  }

  try {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
    const todayIso = getTodayIso(now, timeZone);
    const langName = LANG_LABELS[ctx.language]?.name ?? "English";

    // Enforce RBAC in prompt context: workers only see orders with tasks assigned to them
    const visibleOrders =
      options?.speaker?.role === "worker"
        ? (ctx.openOrders ?? []).filter((o) =>
            o.tasks?.some((tk) => tk.assignee?.toLowerCase() === options.speaker!.name.toLowerCase()),
          )
        : (ctx.openOrders ?? []);

    const recentTurns = history.slice(-8);
    const historyBlock =
      recentTurns.length > 0
        ? [
            "RECENT CONVERSATION (oldest to newest):",
            ...recentTurns.map((turn) => {
              const codes = turn.orderCodes?.length ? ` [orders: ${turn.orderCodes.join(", ")}]` : "";
              return `${turn.role === "user" ? "User" : "Assistant"}: ${turn.text}${codes}`;
            }),
          ].join("\n")
        : "";

    const customerLine =
      options?.speaker?.role === "worker"
        ? `Known customers: ${ctx.customers.map((c) => c.name).join(", ") || "none"}.`
        : `Known customers: ${ctx.customers.map((c) => (c.phone ? `${c.name} (${c.phone})` : c.name)).join(", ") || "none"}.`;

    const systemPrompt = [
      "You are the NLU and conversational assistant for Karigan, a voice assistant for Indian artisan workshops.",
      `Today's date (${timeZone}): ${todayIso}. Trade: ${ctx.trade}. Default unit: ${ctx.defaultUnit}.`,
      `Preferred reply language: ${langName} (${ctx.language}).`,
      options?.speaker ? `Current speaker: ${options.speaker.name} (${options.speaker.role}).` : "",
      `Members: ${ctx.members.map((m) => `${m.name} (${m.role})`).join(", ")}.`,
      `Teams: ${ctx.teams.map((t) => t.name).join(", ") || "none"}.`,
      customerLine,
      visibleOrders.length > 0
        ? `Open orders:\n${visibleOrders.map((o) => `- ${formatOrderForPrompt(o)}`).join("\n")}`
        : "Open orders: none.",
      options?.pendingSummary ? `Pending action awaiting confirmation/answer: ${options.pendingSummary}` : "",
      historyBlock,
      "RULES:",
      "- Return ONLY valid JSON matching one of the schemas below.",
      "- Keep raw spoken values. Mark anything uncertain as certain:false.",
      "- NEVER invent measurement units, dates, phone numbers, order codes, or names that are not in the data above or spoken by the user.",
      "- If a bare number is given for a measurement without a unit (e.g. '38 chest'), omit 'unit'.",
      "- Allowed units: in, cm, ft, m, mm. Allowed languages: en, hi, ta, kn, te, ml.",
      "- Karigan ONLY handles artisan workshop tasks and workshop conversation: creating/looking up workshop orders, assigning work, checking tasks/deliveries, updating progress, marking deliveries, workshop summaries, switching language, confirming/cancelling/correcting pending actions, workshop Q&A, greetings/thanks, and help.",
      "- If the user asks about anything unrelated to workshop operations (e.g., weather, jokes, news, sports, movies, music, recipes, general trivia, math, coding, ordering food/cabs/flights/shopping, medical/legal/financial advice), return {\"kind\":\"out_of_scope\",\"raw\":\"...\",\"topic\":\"...\"}. NEVER force an out-of-scope request into create_order, query, chat, or update_progress.",
      "- FOLLOW-UPS: Use RECENT CONVERSATION to resolve pronouns ('it', 'that one', 'her kurta', 'the first one', 'second one') and implicit targets (e.g. 'what about Meera?', 'when is it due?', 'assign stitching to Imran', 'mark it delivered'). Fill target.code whenever resolvable.",
      "- CONVERSATIONAL & Q&A: If the user greets you, thanks you, asks who you are, or asks a specific/follow-up question about workshop data (measurements, due date, who is working on an order, materials, customer phone, team roster, worker workload, order details), return kind:'chat' with a warm, concise, 1-3 sentence 'reply' in the preferred reply language grounded STRICTLY in the data above.",
      "- MUTATIONS: Never claim in a 'chat' reply that you saved, created, assigned, updated, or delivered anything. Use create_order, assign_work, update_progress, deliver, confirm, deny, or correction for any state change.",
      "- RBAC: If the speaker is a 'worker' and asks to create orders, assign work, deliver orders, or view full workshop summaries, still classify the true intent so the server RBAC gate handles it.",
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
    return { intent: parseWithRules(text, ctx, now, history), engine: "rules", fallbackReason: reason };
  }
}
