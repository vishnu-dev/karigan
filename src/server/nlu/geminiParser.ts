import { GoogleGenAI } from "@google/genai";
import { IntentSchema, type Intent, type WorkshopContext } from "./types";
import { parseWithRules } from "./ruleParser";

const geminiKey = process.env.GEMINI_API_KEY?.trim();
export const geminiEnabled = !!geminiKey;

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: key });
  }
  return geminiClient;
}

export async function parseUtterance(
  text: string,
  ctx: WorkshopContext,
  options?: { now?: Date; pendingSummary?: string | null },
): Promise<{ intent: Intent; engine: "gemini" | "rules" }> {
  const now = options?.now ?? new Date();
  const client = getGeminiClient();

  if (!client) {
    return { intent: parseWithRules(text, ctx, now), engine: "rules" };
  }

  try {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
    const todayIso = now.toISOString().slice(0, 10);
    const systemPrompt = [
      "You are the NLU intent extractor for Karigan, a voice assistant for Indian artisan workshops.",
      `Today's date (UTC): ${todayIso}. Trade: ${ctx.trade}. Default unit: ${ctx.defaultUnit}.`,
      `Members: ${ctx.members.map((m) => `${m.name} (${m.role})`).join(", ")}.`,
      `Teams: ${ctx.teams.map((t) => t.name).join(", ") || "none"}.`,
      `Known customers: ${ctx.customers.map((c) => c.name).join(", ")}.`,
      ctx.openOrders?.length
        ? `Open orders: ${ctx.openOrders.map((o) => `${o.code} (${o.customer}'s ${o.product}, ${o.status})`).join("; ")}.`
        : "",
      options?.pendingSummary ? `Pending action awaiting confirmation: ${options.pendingSummary}` : "",
      "RULES:",
      "- Return ONLY valid JSON matching the Karigan Intent schema.",
      "- Keep raw spoken values. Mark anything uncertain as certain:false.",
      "- NEVER invent measurement units, dates, or names that were not spoken.",
      "- If a bare number is given for a measurement without a unit (e.g. '38 chest'), omit 'unit'.",
      "- Supported kinds: create_order, assign_work, query, update_progress, summary, deliver, switch_language, confirm, deny, correction, help, unknown.",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await client.models.generateContent({
      model,
      contents: text,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    const rawJson = response.text?.trim();
    if (!rawJson) throw new Error("Empty Gemini response");
    const parsed = JSON.parse(rawJson);
    const validated = IntentSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error("Gemini JSON failed IntentSchema validation");
    }
    return { intent: validated.data, engine: "gemini" };
  } catch {
    // Silent fallback to deterministic rule parser
    return { intent: parseWithRules(text, ctx, now), engine: "rules" };
  }
}
