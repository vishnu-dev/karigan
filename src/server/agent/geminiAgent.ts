import { Type, type Content, type FunctionDeclaration } from "@google/genai";
import { LANG_LABELS, type Lang, type Member, type MessageCard } from "@/shared/types";
import type { PendingActionRecord } from "@/server/db/store";
import { getTodayIso } from "@/server/nlu/dates";
import { GEMINI_TIMEOUT_MS, getGeminiClient } from "@/server/nlu/geminiParser";
import type { ConversationTurn, OpenOrderContext, WorkshopContext } from "@/server/nlu/types";

export interface AgentToolExecutionResult {
  result: Record<string, unknown>;
  card?: MessageCard | null;
  language?: Lang;
  fallbackText?: string;
  rbacBlocked?: boolean;
}

export type AgentToolName =
  | "draft_create_order"
  | "update_pending_draft"
  | "confirm_pending_action"
  | "cancel_pending_action"
  | "draft_assign_work"
  | "draft_update_progress"
  | "draft_deliver_order"
  | "query_orders"
  | "get_my_tasks"
  | "get_summary"
  | "switch_language";

export type AgentToolExecutor = (
  name: AgentToolName,
  args: Record<string, unknown>,
) => Promise<AgentToolExecutionResult>;

export interface GeminiGenerateResponse {
  text?: string;
  functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>;
  candidates?: Array<{ content?: Content }>;
}

export interface GeminiLikeClient {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<GeminiGenerateResponse>;
  };
}

export interface GeminiAgentResult {
  text: string;
  card: MessageCard | null;
  language: Lang;
  nluEngine: "gemini" | "gate";
  toolCallsCount: number;
}

export const WORKSHOP_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "draft_create_order",
    description:
      "Draft a new workshop order for leader confirmation. NEVER saves immediately; creates a pending draft and asks the user to confirm (or asks for missing required fields like customer, product, measurement unit, or unknown worker).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer: { type: Type.STRING, description: "Customer name, if spoken." },
        product: { type: Type.STRING, description: "Item or product being ordered, if spoken." },
        quantity: { type: Type.NUMBER, description: "Quantity (defaults to 1)." },
        materials: { type: Type.STRING, description: "Materials or fabric, if spoken." },
        dueDate: { type: Type.STRING, description: "Due date in YYYY-MM-DD format, resolved from today's date." },
        measurements: {
          type: Type.ARRAY,
          description: "Spoken measurements. Omit 'unit' if the user gave a bare number without a unit.",
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: "Measurement name e.g. chest, length, waist, width, height." },
              value: { type: Type.NUMBER, description: "Numeric value." },
              unit: { type: Type.STRING, description: "One of: in, cm, ft, m, mm. Omit if not spoken." },
            },
            required: ["name", "value"],
          },
        },
        assignments: {
          type: Type.ARRAY,
          description: "Optional initial stage assignments to workers or teams.",
          items: {
            type: Type.OBJECT,
            properties: {
              stage: { type: Type.STRING, description: "Work stage e.g. cutting, stitching, polishing, painting." },
              assignee: { type: Type.STRING, description: "Worker or team name." },
            },
            required: ["stage", "assignee"],
          },
        },
        specs: {
          type: Type.OBJECT,
          description: "Optional extra specs key-value pairs (e.g. seats: '6-seater').",
        },
      },
    },
  },
  {
    name: "update_pending_draft",
    description:
      "Modify or answer a clarification for the currently active pending action (e.g. provide missing customer/product/unit/worker/order choice, or change a measurement, due date, material, quantity, or assignee on the pending draft).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer: { type: Type.STRING, description: "New or clarified customer name." },
        product: { type: Type.STRING, description: "New or clarified product/item name." },
        quantity: { type: Type.NUMBER, description: "Updated quantity." },
        materials: { type: Type.STRING, description: "Updated materials." },
        dueDate: { type: Type.STRING, description: "Updated due date in YYYY-MM-DD format." },
        unit: { type: Type.STRING, description: "Clarified or updated measurement unit: in, cm, ft, m, or mm." },
        measurements: {
          type: Type.ARRAY,
          description: "Measurements to add or update.",
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              value: { type: Type.NUMBER },
              unit: { type: Type.STRING },
            },
            required: ["name", "value"],
          },
        },
        assignee: { type: Type.STRING, description: "Clarified or updated worker/team name." },
        stage: { type: Type.STRING, description: "Stage name for assignment update." },
        orderCode: { type: Type.STRING, description: "Clarified order code when disambiguating between multiple matching orders." },
      },
    },
  },
  {
    name: "confirm_pending_action",
    description:
      "Confirm and save/execute the currently pending draft action to the database. Call when the user agrees in any language or code-mix (e.g. 'yes', 'save kar do', 'haan kar do', 'save pannunga', 'save maadi', 'looks good, go ahead').",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "cancel_pending_action",
    description:
      "Cancel and discard the currently pending draft action without saving anything. Call when the user declines (e.g. 'no', 'cancel', 'rehne do', 'chhodo', 'mat karo', 'vendaam').",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "draft_assign_work",
    description:
      "Draft assigning a work stage on an existing order to a worker or team (leader only). Creates a pending draft for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderCode: { type: Type.STRING, description: "Order code if known or resolved from conversation history (e.g. TL-101)." },
        customer: { type: Type.STRING, description: "Customer name if spoken." },
        product: { type: Type.STRING, description: "Product name if spoken." },
        stage: { type: Type.STRING, description: "Work stage (e.g. cutting, stitching, ironing, polishing)." },
        assignee: { type: Type.STRING, description: "Worker or team name to assign to." },
        dueDate: { type: Type.STRING, description: "Optional due date in YYYY-MM-DD format." },
      },
      required: ["assignee"],
    },
  },
  {
    name: "draft_update_progress",
    description:
      "Draft updating task progress status on an order. Creates a pending draft for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderCode: { type: Type.STRING, description: "Order code if known or resolved from history." },
        customer: { type: Type.STRING, description: "Customer name if spoken." },
        product: { type: Type.STRING, description: "Product name if spoken." },
        updates: {
          type: Type.ARRAY,
          description: "One or more stage status updates.",
          items: {
            type: Type.OBJECT,
            properties: {
              stage: { type: Type.STRING, description: "Stage name if spoken." },
              status: { type: Type.STRING, description: "One of: Pending, In Progress, Completed." },
            },
            required: ["status"],
          },
        },
      },
      required: ["updates"],
    },
  },
  {
    name: "draft_deliver_order",
    description:
      "Draft marking an existing order as Delivered (leader only). Creates a pending draft for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderCode: { type: Type.STRING, description: "Order code if known or resolved from history." },
        customer: { type: Type.STRING, description: "Customer name if spoken." },
        product: { type: Type.STRING, description: "Product name if spoken." },
      },
    },
  },
  {
    name: "query_orders",
    description:
      "Look up workshop orders and display an order list card (deliveries, urgent, pending, overdue, or search by customer/product/code).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: "One of: deliveries, urgent, pending, overdue, order_lookup.",
        },
        period: {
          type: Type.STRING,
          description: "For deliveries: today, tomorrow, week, or all.",
        },
        search: {
          type: Type.STRING,
          description: "Search term (customer name, product, or order code) for order_lookup.",
        },
      },
      required: ["scope"],
    },
  },
  {
    name: "get_my_tasks",
    description:
      "Get the current speaker's assigned tasks and display a task list card.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING, description: "Optional period: today, tomorrow, week, or all." },
      },
    },
  },
  {
    name: "get_summary",
    description:
      "Get today's or this week's workshop summary and display a summary card (leader only).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING, description: "Either 'today' or 'week'." },
      },
      required: ["period"],
    },
  },
  {
    name: "switch_language",
    description:
      "Switch the user's preferred reply language.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        language: { type: Type.STRING, description: "One of: en, hi, ta, kn, te, ml." },
      },
      required: ["language"],
    },
  },
];

const VALID_TOOL_NAMES = new Set<string>(WORKSHOP_FUNCTION_DECLARATIONS.map((d) => d.name!));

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

function formatPendingForPrompt(pending: PendingActionRecord | null): string {
  if (!pending) return "Active pending action: none.";
  const payload = pending.payload as Record<string, unknown> | null;
  const awaitingField = payload && typeof payload.awaitingField === "string" ? payload.awaitingField : undefined;
  const summaryLine = `Active pending action: type=${pending.action_type}${awaitingField ? `, awaitingField=${awaitingField}` : ""}, summary="${pending.summary_text}"`;
  let payloadJson = "";
  try {
    payloadJson = JSON.stringify(pending.payload);
    if (payloadJson.length > 800) payloadJson = payloadJson.slice(0, 800) + "...";
  } catch {
    payloadJson = "";
  }
  return payloadJson ? `${summaryLine}\nPending payload: ${payloadJson}` : summaryLine;
}

const LANG_SCRIPT_HINT: Record<Lang, string> = {
  en: "English",
  hi: "Hindi (हिन्दी) in Devanagari script",
  ta: "Tamil (தமிழ்) in Tamil script",
  kn: "Kannada (ಕನ್ನಡ) in Kannada script",
  te: "Telugu (తెలుగు) in Telugu script",
  ml: "Malayalam (മലയാളം) in Malayalam script",
};

export function describeReplyLanguage(lang: Lang): string {
  return LANG_SCRIPT_HINT[lang] ?? "English";
}

export function buildAgentSystemPrompt(params: {
  ctx: WorkshopContext;
  member: Member;
  pending: PendingActionRecord | null;
  timeZone: string;
  now: Date;
  replyLanguage?: Lang;
}): string {
  const { ctx, member, pending, timeZone, now } = params;
  const activeLang = params.replyLanguage ?? ctx.language;
  const todayIso = getTodayIso(now, timeZone);
  const langName = LANG_LABELS[activeLang]?.name ?? "English";
  const langDesc = describeReplyLanguage(activeLang);

  // Enforce RBAC in prompt context: workers only see orders with tasks assigned to them
  const visibleOrders =
    member.role === "worker"
      ? (ctx.openOrders ?? []).filter((o) =>
          o.tasks?.some((tk) => tk.assignee?.toLowerCase() === member.name.toLowerCase()),
        )
      : (ctx.openOrders ?? []);

  const customerLine =
    member.role === "worker"
      ? `Known customers: ${ctx.customers.map((c) => c.name).join(", ") || "none"}.`
      : `Known customers: ${ctx.customers.map((c) => (c.phone ? `${c.name} (${c.phone})` : c.name)).join(", ") || "none"}.`;

  return [
    "You are Karigan, a warm, concise, voice-first conversational assistant for Indian artisan workshops.",
    `Today's date (${timeZone}): ${todayIso}. Trade: ${ctx.trade}. Default unit: ${ctx.defaultUnit}.`,
    `SELECTED REPLY LANGUAGE (MANDATORY): ${langDesc} (code: ${activeLang}).`,
    `Current speaker: ${member.name} (role: ${member.role}).`,
    `Members: ${ctx.members.map((m) => `${m.name} (${m.role})`).join(", ")}.`,
    `Teams: ${ctx.teams.map((t) => t.name).join(", ") || "none"}.`,
    customerLine,
    visibleOrders.length > 0
      ? `Open orders:\n${visibleOrders.map((o) => `- ${formatOrderForPrompt(o)}`).join("\n")}`
      : "Open orders: none.",
    formatPendingForPrompt(pending),
    "",
    "CONVERSATION & TOOL RULES:",
    "- Understand natural conversation in English, Hindi, Tamil, Kannada, Telugu, Malayalam, and code-mixed speech (Hinglish, Tanglish, Kanglish, Tenglish, Manglish).",
    `- LANGUAGE RULE (STRICT): You MUST reply ONLY in ${langDesc}. Even if the user types or speaks in English, another language, or Romanized code-mix, ALWAYS write your reply strictly in ${langDesc} (keep proper nouns like person names and order codes such as TL-101 intact). Never reply in a different language unless the user explicitly asks to switch language via \`switch_language\`, in which case immediately reply in the newly selected language.`,
    `- Reply warmly and concisely (1–3 short spoken sentences, no markdown tables or bullet lists) in ${langName}.`,
    "- NEVER invent measurement units, dates, phone numbers, order codes, or names. If a measurement has no unit spoken (e.g. '38 chest'), omit 'unit' in the tool call so the server asks.",
    "- STATE CHANGES REQUIRE TOOLS: Never claim you saved, created, updated, assigned, cancelled, or delivered anything unless a tool call succeeded.",
    "- PENDING ACTIONS:",
    "  * When there is an active pending action ready for confirmation (`create_order`, `assign_work`, `update_progress`, `deliver`) and the user confirms in any phrasing (e.g. 'yes', 'save kar do', 'haan kar do', 'save pannunga', 'save maadi', 'looks good', 'go ahead'), call `confirm_pending_action`.",
    "  * If the user both edits AND confirms in one turn (e.g. 'Friday kar do aur save kar do' or 'make it 40 chest and save it'), first call `update_pending_draft`, then if the draft is ready, call `confirm_pending_action`.",
    "  * If there is a pending clarification (`clarify_create_order`, `clarify_assign_work`, `clarify_order_choice`) and the user answers it, call `update_pending_draft` with the clarified field.",
    "  * If the user says 'save kar do' or 'cancel' when there is NO active pending action, respond naturally that nothing is currently waiting to be saved and ask how you can help.",
    "  * If the user asks a side question while a pending action exists (e.g. 'who is on my team?'), answer the question directly without calling `cancel_pending_action`.",
    "- QUERIES & Q&A:",
    "  * For listing orders/deliveries/urgent/overdue/pending or looking up an order, call `query_orders` so the UI shows the card.",
    "  * For 'what is my work / tasks', call `get_my_tasks`.",
    "  * For daily/weekly summary, call `get_summary`.",
    "  * For specific conversational Q&A (measurements, due date, who is working on an order, customer phone, team roster, worker workload, greetings, thanks, help), answer directly grounded strictly in the workshop data above.",
    "- SCOPE: Karigan ONLY helps with artisan workshop operations and workshop conversation. Politely decline unrelated topics (weather, jokes, news, sports, movies, recipes, food delivery, coding, medical/legal/financial advice) in 1 sentence and steer back to workshop tasks.",
    "- RBAC: If a worker asks for a leader-only action (creating orders, assigning work, delivering orders, full workshop summary, other workers' workloads, customer phone numbers), call the relevant tool or politely explain only the workshop leader can do that.",
  ].join("\n");
}

function buildConversationContents(history: ConversationTurn[], currentText: string): Content[] {
  const contents: Content[] = [];
  for (const turn of history.slice(-8)) {
    const codes = turn.orderCodes?.length ? ` [orders: ${turn.orderCodes.join(", ")}]` : "";
    contents.push({
      role: turn.role === "user" ? "user" : "model",
      parts: [{ text: `${turn.text}${codes}` }],
    });
  }
  contents.push({
    role: "user",
    parts: [{ text: currentText }],
  });
  return contents;
}

async function generateWithTimeout(
  client: GeminiLikeClient,
  params: Record<string, unknown>,
  timeoutMs: number,
): Promise<GeminiGenerateResponse> {
  return Promise.race([
    client.models.generateContent(params),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Gemini agent timeout after ${timeoutMs}ms`)), timeoutMs),
    ),
  ]);
}

export async function runGeminiAgent(params: {
  client?: GeminiLikeClient | null;
  text: string;
  ctx: WorkshopContext;
  member: Member;
  pending: PendingActionRecord | null;
  history: ConversationTurn[];
  timeZone: string;
  now: Date;
  executeTool: AgentToolExecutor;
  timeoutMs?: number;
}): Promise<GeminiAgentResult | null> {
  const client = params.client !== undefined ? params.client : (getGeminiClient() as unknown as GeminiLikeClient | null);
  if (!client) return null;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
  const timeoutMs = params.timeoutMs ?? GEMINI_TIMEOUT_MS;
  let activeLanguage: Lang = params.member.language;
  let systemInstruction = buildAgentSystemPrompt({
    ctx: params.ctx,
    member: params.member,
    pending: params.pending,
    timeZone: params.timeZone,
    now: params.now,
    replyLanguage: activeLanguage,
  });

  const contents = buildConversationContents(params.history, params.text);
  let latestCard: MessageCard | null = null;
  let lastFallbackText: string | undefined;
  let rbacBlocked = false;
  let toolCallsCount = 0;

  const MAX_ROUNDS = 3;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let response: GeminiGenerateResponse;
    try {
      response = await generateWithTimeout(
        client,
        {
          model,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: WORKSHOP_FUNCTION_DECLARATIONS }],
            temperature: 0.2,
          },
        },
        timeoutMs,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : "unknown_gemini_agent_error";
      console.warn(
        JSON.stringify({
          level: "warn",
          component: "agent.gemini",
          event: toolCallsCount > 0 ? "post_tool_fallback_text" : "fallback_to_nlu",
          round,
          reason,
        }),
      );
      if (toolCallsCount > 0 && lastFallbackText) {
        return {
          text: lastFallbackText,
          card: latestCard,
          language: activeLanguage,
          nluEngine: rbacBlocked ? "gate" : "gemini",
          toolCallsCount,
        };
      }
      return null;
    }

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const replyText = response.text?.trim() || lastFallbackText;
      if (!replyText) return null;
      return {
        text: replyText,
        card: latestCard,
        language: activeLanguage,
        nluEngine: rbacBlocked ? "gate" : "gemini",
        toolCallsCount,
      };
    }

    // Preserve the model's function-call turn in contents
    const modelContent: Content = response.candidates?.[0]?.content ?? {
      role: "model",
      parts: calls.map((c) => ({
        functionCall: {
          name: c.name ?? "",
          args: c.args ?? {},
        },
      })),
    };
    contents.push(modelContent);

    const functionResponseParts: Array<{
      functionResponse: { name: string; response: Record<string, unknown> };
    }> = [];

    for (const call of calls) {
      const toolName = call.name ?? "";
      if (!VALID_TOOL_NAMES.has(toolName)) {
        functionResponseParts.push({
          functionResponse: {
            name: toolName || "unknown_tool",
            response: { ok: false, error: `Unknown tool: ${toolName}` },
          },
        });
        continue;
      }

      toolCallsCount += 1;
      const exec = await params.executeTool(toolName as AgentToolName, call.args ?? {});
      if (exec.card !== undefined) latestCard = exec.card;
      if (exec.language && exec.language !== activeLanguage) {
        activeLanguage = exec.language;
        systemInstruction = buildAgentSystemPrompt({
          ctx: params.ctx,
          member: params.member,
          pending: params.pending,
          timeZone: params.timeZone,
          now: params.now,
          replyLanguage: activeLanguage,
        });
      }
      if (exec.fallbackText) lastFallbackText = exec.fallbackText;
      if (exec.rbacBlocked) rbacBlocked = true;

      functionResponseParts.push({
        functionResponse: {
          name: toolName,
          response: exec.result,
        },
      });
    }

    contents.push({
      role: "user",
      parts: functionResponseParts,
    });
  }

  if (lastFallbackText) {
    return {
      text: lastFallbackText,
      card: latestCard,
      language: activeLanguage,
      nluEngine: rbacBlocked ? "gate" : "gemini",
      toolCallsCount,
    };
  }
  return null;
}
