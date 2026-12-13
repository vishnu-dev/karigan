import type { KariganStore, PendingActionRecord } from "@/server/db/store";
import { addDaysIso, DEFAULT_TIMEZONE, formatReadableDate, getTodayIso, resolveDateExpr } from "@/server/nlu/dates";
import { isGeminiEnabled, parseUtterance } from "@/server/nlu/geminiParser";
import { matchEntity } from "@/server/nlu/phonetics";
import { extractMeasurements } from "@/server/nlu/ruleParser";
import type { ConversationTurn, Intent, Measurement, OrderRef, WorkshopContext } from "@/server/nlu/types";
import {
  LANG_LABELS,
  type ChatMessage,
  type ClarifyCardData,
  type JobCardData,
  type Lang,
  type MeasurementUnit,
  type Member,
  type MessageCard,
  type OrderRecord,
  type TaskListCardData,
  type TaskStatus,
} from "@/shared/types";
import {
  runGeminiAgent,
  type AgentToolExecutionResult,
  type AgentToolName,
  type GeminiLikeClient,
} from "./geminiAgent";
import { getTemplates } from "./i18n/responses";

export interface UtteranceMeta {
  confidence?: number;
  engine?: string;
  snr?: number;
  now?: Date;
  skipQuotaCheck?: boolean;
  geminiClient?: GeminiLikeClient | null;
}

export interface DialogueResult {
  text: string;
  language: Lang;
  card: MessageCard | null;
  nluEngine: "gemini" | "rules" | "gate";
  userMessageId: string;
  assistantMessageId: string;
  quotaExceeded?: boolean;
}

interface CreateOrderDraft {
  customer?: string;
  product?: string;
  quantity: number;
  materials?: string | null;
  specs: Record<string, string>;
  measurements: Measurement[];
  dueDate?: string | null;
  assignments: Array<{
    stage: string;
    assigneeRaw: string;
    assigneeName?: string;
    assigneeMemberId?: string | null;
    assigneeTeamId?: string | null;
    certain: boolean;
  }>;
  awaitingField?: "unit" | "customer" | "product" | "due" | "worker";
  unknownWorkerIndex?: number;
}

interface AssignWorkDraft {
  orderId: string;
  orderCode: string;
  customerName: string;
  product: string;
  stage: string;
  assigneeName: string;
  assigneeMemberId: string | null;
  assigneeTeamId: string | null;
  dueDate: string | null;
}

interface ClarifyAssignWorkDraft {
  orderId: string;
  stage?: string;
  dueDate: string | null;
}

interface UpdateProgressDraft {
  orderId: string;
  orderCode: string;
  customerName: string;
  product: string;
  updates: Array<{ stage?: string; status: TaskStatus }>;
}

interface DeliverDraft {
  orderId: string;
  orderCode: string;
  customerName: string;
  product: string;
}

interface ClarifyOrderChoiceDraft {
  originalIntent: Intent;
  candidates: Array<{ orderId: string; code: string; customerName: string; product: string }>;
}

function extractOrderCodesFromMessage(msg: ChatMessage): string[] {
  const codes: string[] = [];
  const add = (c?: string | null) => {
    if (!c) return;
    const norm = c.trim().toUpperCase();
    if (/^[A-Z]{2,3}-\d{3,5}$/.test(norm) && !codes.includes(norm)) {
      codes.push(norm);
    }
  };
  if (msg.card) {
    if (msg.card.type === "job_card") {
      add(msg.card.orderCode);
    } else if (msg.card.type === "task_list") {
      for (const tk of msg.card.tasks) add(tk.orderCode);
    } else if (msg.card.type === "clarify") {
      for (const opt of msg.card.options) add(opt.utterance);
    }
  }
  const matches = msg.text.match(/\b[A-Z]{2,3}-\d{3,5}\b/gi);
  if (matches) {
    for (const m of matches) add(m);
  }
  return codes;
}

function buildConversationHistory(messages: ChatMessage[], excludeId?: string): ConversationTurn[] {
  return messages
    .filter((m) => m.id !== excludeId)
    .slice(-8)
    .map((m) => {
      const orderCodes = extractOrderCodesFromMessage(m);
      return {
        role: m.role,
        text: m.text,
        orderCodes: orderCodes.length > 0 ? orderCodes : undefined,
      };
    });
}

function getMostRecentOrderCode(history: ConversationTurn[]): string | undefined {
  for (let i = history.length - 1; i >= 0; i--) {
    const codes = history[i].orderCodes;
    if (codes && codes.length > 0) return codes[0];
  }
  return undefined;
}

function cleanClarifyAnswer(raw: string, field: "customer" | "product"): string {
  let cleaned = raw.trim().replace(/[.!?]+$/, "").trim();
  if (field === "customer") {
    cleaned = cleaned.replace(/^(?:it(?:'s| is)\s+for|this\s+is\s+for|for|customer(?:\s+name)?\s+is|name\s+is)\s+/i, "");
  } else {
    cleaned = cleaned.replace(/^(?:it(?:'s| is)\s+(?:a|an)?|make\s+it\s+(?:a|an)?|item\s+is|product\s+is|a|an)\s+/i, "");
  }
  return cleaned.trim() || raw.trim();
}

function resolveWorkerOrTeam(
  raw: string,
  ctx: WorkshopContext,
): { name: string; memberId: string | null; teamId: string | null; certain: boolean } {
  const teamMatch = matchEntity(raw, ctx.teams);
  if (teamMatch && (/team|டீம்|टीम|టీమ్/i.test(raw) || teamMatch.score >= 0.9)) {
    return { name: teamMatch.entity.name, memberId: null, teamId: teamMatch.entity.id, certain: teamMatch.certain };
  }
  const memMatch = matchEntity(raw, ctx.members);
  if (memMatch) {
    return { name: memMatch.entity.name, memberId: memMatch.entity.id, teamId: null, certain: memMatch.certain };
  }
  if (teamMatch) {
    return { name: teamMatch.entity.name, memberId: null, teamId: teamMatch.entity.id, certain: teamMatch.certain };
  }
  return { name: raw, memberId: null, teamId: null, certain: false };
}

async function findMatchingOrders(
  store: KariganStore,
  workshopId: string,
  ref: OrderRef,
): Promise<OrderRecord[]> {
  const openOrders = (await store.listOrders(workshopId)).filter(
    (o) => o.status !== "Delivered" && o.status !== "Cancelled",
  );
  if (ref.code) {
    const exact = openOrders.filter((o) => o.code.toLowerCase() === ref.code!.toLowerCase());
    if (exact.length > 0) return exact;
  }

  const scored = openOrders
    .map((o) => {
      let score = 0;
      if (ref.customer && o.customer_name.toLowerCase().includes(ref.customer.toLowerCase())) score += 2;
      if (ref.product && o.product.toLowerCase().includes(ref.product.toLowerCase())) score += 2;
      if (ref.raw) {
        const lower = ref.raw.toLowerCase();
        if (lower.includes(o.customer_name.toLowerCase())) score += 1;
        if (lower.includes(o.product.toLowerCase())) score += 1;
      }
      return { order: o, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return [];
  const topScore = scored[0].score;
  return scored.filter((s) => s.score === topScore).map((s) => s.order);
}

function buildCreateOrderReadback(draft: CreateOrderDraft, lang: Lang): string {
  const t = getTemplates(lang);
  const parts: string[] = [];
  const qtyPrefix = draft.quantity > 1 ? `${draft.quantity} ` : "";
  const matPrefix = draft.materials ? `${draft.materials} ` : "";
  parts.push(`${qtyPrefix}${matPrefix}${draft.product ?? "order"} ${t.forLabel} ${draft.customer ?? "customer"}`);
  if (draft.measurements.length > 0) {
    const mStr = draft.measurements.map((m) => `${m.name} ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(", ");
    parts.push(`${t.measurementsLabel}: ${mStr}`);
  }
  if (draft.dueDate) {
    parts.push(`${t.dueLabel} ${formatReadableDate(draft.dueDate)}`);
  }
  if (draft.assignments.length > 0) {
    const aStr = draft.assignments.map((a) => `${a.stage} → ${a.assigneeName ?? a.assigneeRaw}`).join(", ");
    parts.push(`${t.assigningLabel} ${aStr}`);
  }
  return parts.join("; ") + ".";
}

function buildDraftJobCard(draft: CreateOrderDraft): JobCardData {
  return {
    type: "job_card",
    mode: "draft",
    actionType: "create_order",
    customerName: draft.customer ?? "Customer",
    product: draft.product ?? "Order",
    quantity: draft.quantity,
    materials: draft.materials,
    specs: draft.specs,
    measurements: draft.measurements,
    dueDate: draft.dueDate,
    status: draft.assignments.length > 0 ? "Assigned" : "New",
    assignments: draft.assignments.map((a) => ({
      stage: a.stage,
      assigneeName: a.assigneeName ?? a.assigneeRaw,
      status: "Pending",
      dueDate: draft.dueDate,
    })),
  };
}

async function validateAndPromptCreateOrder(
  store: KariganStore,
  member: Member,
  ctx: WorkshopContext,
  draft: CreateOrderDraft,
  now: Date,
): Promise<{ text: string; card: MessageCard | null }> {
  const t = getTemplates(member.language);

  const missingUnit = draft.measurements.filter((m) => !m.unit);
  if (missingUnit.length > 0) {
    const vals = missingUnit.map((m) => `${m.value} ${m.name}`).join(" and ");
    draft.awaitingField = "unit";
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askUnit(vals),
      options: [
        { label: "Inches (in)", utterance: "inches" },
        { label: "Centimetres (cm)", utterance: "cm" },
        { label: "Feet (ft)", utterance: "feet" },
      ],
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_create_order",
      payload: draft,
      summaryText: card.question,
      card,
      now,
    });
    return { text: card.question, card };
  }

  const badWorkerIdx = draft.assignments.findIndex((a) => !a.certain);
  if (badWorkerIdx >= 0) {
    const bad = draft.assignments[badWorkerIdx];
    const rosterNames = [
      ...ctx.members.filter((m) => m.role === "worker").map((m) => m.name),
      ...ctx.teams.map((tm) => tm.name),
    ];
    draft.awaitingField = "worker";
    draft.unknownWorkerIndex = badWorkerIdx;
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askUnknownWorker(bad.assigneeRaw, rosterNames.join(", ")),
      options: rosterNames.map((name) => ({ label: name, utterance: name })),
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_create_order",
      payload: draft,
      summaryText: card.question,
      card,
      now,
    });
    return { text: card.question, card };
  }

  if (!draft.customer) {
    draft.awaitingField = "customer";
    const q = t.askMissingField("customer name");
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_create_order",
      payload: draft,
      summaryText: q,
      card: null,
      now,
    });
    return { text: q, card: null };
  }

  if (!draft.product) {
    draft.awaitingField = "product";
    const q = t.askMissingField("item or product");
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_create_order",
      payload: draft,
      summaryText: q,
      card: null,
      now,
    });
    return { text: q, card: null };
  }

  draft.awaitingField = undefined;
  const summary = buildCreateOrderReadback(draft, member.language);
  const card = buildDraftJobCard(draft);
  await store.setPendingAction({
    memberId: member.id,
    workshopId: member.workshop_id,
    actionType: "create_order",
    payload: draft,
    summaryText: summary,
    card,
    now,
  });
  return { text: t.confirmPrompt(summary), card };
}

async function executePendingAction(
  store: KariganStore,
  member: Member,
  pending: PendingActionRecord,
  now: Date,
): Promise<{ text: string; card: MessageCard | null }> {
  const t = getTemplates(member.language);

  if (pending.action_type === "create_order") {
    const draft = pending.payload as CreateOrderDraft;
    const ws = await store.getWorkshop(member.workshop_id);
    const created = await store.createOrderWithTasks({
      workshopId: member.workshop_id,
      customerName: draft.customer ?? "Walk-in Customer",
      product: draft.product ?? "Order",
      trade: ws?.trade ?? "tailoring",
      quantity: draft.quantity,
      materials: draft.materials,
      specs: draft.specs,
      measurements: draft.measurements,
      dueDate: draft.dueDate,
      createdByMemberId: member.id,
      tasks: draft.assignments.map((a) => ({
        stage: a.stage,
        assigneeMemberId: a.assigneeMemberId ?? null,
        assigneeTeamId: a.assigneeTeamId ?? null,
        dueDate: draft.dueDate ?? null,
      })),
      now,
    });

    await store.clearPendingAction(member.id);

    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "create_order",
      orderId: created.id,
      orderCode: created.code,
      customerName: created.customer_name,
      customerPhone: created.customer_phone,
      product: created.product,
      quantity: created.quantity,
      materials: created.materials,
      specs: created.specs,
      measurements: created.measurements,
      dueDate: created.due_date,
      status: created.status,
      assignments: created.tasks.map((tk) => ({
        stage: tk.stage,
        assigneeName: tk.assignee_name ?? "Unassigned",
        status: tk.status,
        dueDate: tk.due_date,
      })),
    };
    return {
      text: t.savedOrder(created.code, created.customer_name, created.product),
      card: savedCard,
    };
  }

  if (pending.action_type === "assign_work") {
    const draft = pending.payload as AssignWorkDraft;
    const updated = await store.upsertOrderTask({
      workshopId: member.workshop_id,
      orderId: draft.orderId,
      stage: draft.stage,
      assigneeMemberId: draft.assigneeMemberId,
      assigneeTeamId: draft.assigneeTeamId,
      dueDate: draft.dueDate,
      actorMemberId: member.id,
      now,
    });
    await store.clearPendingAction(member.id);

    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "assign_work",
      orderId: updated?.id ?? draft.orderId,
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      customerPhone: updated?.customer_phone ?? null,
      product: draft.product,
      quantity: updated?.quantity ?? 1,
      measurements: updated?.measurements ?? [],
      dueDate: updated?.due_date ?? draft.dueDate,
      status: updated?.status ?? "Assigned",
      assignments: (updated?.tasks ?? []).map((tk) => ({
        stage: tk.stage,
        assigneeName: tk.assignee_name ?? "Unassigned",
        status: tk.status,
        dueDate: tk.due_date,
      })),
    };
    return {
      text: t.savedUpdate(`${draft.stage} on ${draft.orderCode} assigned to ${draft.assigneeName}`),
      card: savedCard,
    };
  }

  if (pending.action_type === "update_progress") {
    const draft = pending.payload as UpdateProgressDraft;
    let latest: OrderRecord | null = null;
    const updatedNames: string[] = [];
    for (const u of draft.updates) {
      latest = await store.updateTaskStatus({
        workshopId: member.workshop_id,
        orderId: draft.orderId,
        stage: u.stage,
        status: u.status,
        actorMemberId: member.id,
        now,
      });
      updatedNames.push(`${u.stage ?? "task"} → ${u.status}`);
    }
    await store.clearPendingAction(member.id);

    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "update_progress",
      orderId: latest?.id ?? draft.orderId,
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      customerPhone: latest?.customer_phone ?? null,
      product: draft.product,
      quantity: latest?.quantity ?? 1,
      measurements: latest?.measurements ?? [],
      dueDate: latest?.due_date ?? null,
      status: latest?.status ?? "In Progress",
      assignments: (latest?.tasks ?? []).map((tk) => ({
        stage: tk.stage,
        assigneeName: tk.assignee_name ?? "Unassigned",
        status: tk.status,
        dueDate: tk.due_date,
      })),
    };
    return { text: t.savedUpdate(updatedNames.join(", ") || `${draft.orderCode} updated`), card: savedCard };
  }

  if (pending.action_type === "deliver") {
    const draft = pending.payload as DeliverDraft;
    const delivered = await store.deliverOrder(member.workshop_id, draft.orderId, member.id, now);
    await store.clearPendingAction(member.id);
    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "deliver",
      orderId: delivered?.id ?? draft.orderId,
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      customerPhone: delivered?.customer_phone ?? null,
      product: draft.product,
      quantity: delivered?.quantity ?? 1,
      measurements: delivered?.measurements ?? [],
      status: "Delivered",
      assignments: [],
    };
    return { text: t.savedUpdate(`${draft.orderCode} marked Delivered`), card: savedCard };
  }

  await store.clearPendingAction(member.id);
  return { text: t.cancelled, card: null };
}

async function prepareOrderAction(
  store: KariganStore,
  member: Member,
  ctx: WorkshopContext,
  intent: Extract<Intent, { kind: "assign_work" | "update_progress" | "deliver" }>,
  order: OrderRecord,
  now: Date,
): Promise<{ text: string; card: MessageCard }> {
  const t = getTemplates(member.language);

  if (intent.kind === "assign_work") {
    const resolved = resolveWorkerOrTeam(intent.assignee.raw, ctx);
    if (!resolved.certain) {
      const roster = [
        ...ctx.members.filter((m) => m.role === "worker").map((m) => m.name),
        ...ctx.teams.map((tm) => tm.name),
      ];
      const card: ClarifyCardData = {
        type: "clarify",
        question: t.askUnknownWorker(intent.assignee.raw, roster.join(", ")),
        options: roster.map((name) => ({
          label: name,
          utterance: `Assign ${order.code} ${intent.stage ?? "work"} to ${name}`,
        })),
      };
      const clarifyDraft: ClarifyAssignWorkDraft = {
        orderId: order.id,
        stage: intent.stage,
        dueDate: intent.due?.value.isoDate ?? order.due_date,
      };
      await store.setPendingAction({
        memberId: member.id,
        workshopId: member.workshop_id,
        actionType: "clarify_assign_work",
        payload: clarifyDraft,
        summaryText: card.question,
        card,
        now,
      });
      return { text: card.question, card };
    }
    const draft: AssignWorkDraft = {
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customer_name,
      product: order.product,
      stage: intent.stage ?? order.tasks[0]?.stage ?? "work",
      assigneeName: resolved.name,
      assigneeMemberId: resolved.memberId,
      assigneeTeamId: resolved.teamId,
      dueDate: intent.due?.value.isoDate ?? order.due_date,
    };
    const dueStr = draft.dueDate ? `, ${t.dueLabel} ${formatReadableDate(draft.dueDate)}` : "";
    const summary = t.assignSummary(draft.stage, order.code, order.customer_name, order.product, draft.assigneeName, dueStr);
    const card: JobCardData = {
      type: "job_card",
      mode: "draft",
      actionType: "assign_work",
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      product: order.product,
      quantity: order.quantity,
      measurements: order.measurements,
      dueDate: draft.dueDate,
      status: order.status,
      assignments: [{ stage: draft.stage, assigneeName: draft.assigneeName, status: "Pending", dueDate: draft.dueDate }],
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "assign_work",
      payload: draft,
      summaryText: summary,
      card,
      now,
    });
    return { text: t.confirmPrompt(summary), card };
  }

  if (intent.kind === "update_progress") {
    const draft: UpdateProgressDraft = {
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customer_name,
      product: order.product,
      updates: intent.updates.map((u) => ({ stage: u.stage, status: u.status })),
    };
    const desc = draft.updates.map((u) => `${u.stage ?? "task"} → ${u.status}`).join(", ");
    const summary = t.progressSummary(order.code, order.customer_name, order.product, desc);
    const card: JobCardData = {
      type: "job_card",
      mode: "draft",
      actionType: "update_progress",
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      product: order.product,
      quantity: order.quantity,
      measurements: order.measurements,
      dueDate: order.due_date,
      status: order.status,
      assignments: order.tasks.map((tk) => {
        const match = draft.updates.find((u) => u.stage?.toLowerCase() === tk.stage.toLowerCase());
        return {
          stage: tk.stage,
          assigneeName: tk.assignee_name ?? "Unassigned",
          status: match ? match.status : tk.status,
          dueDate: tk.due_date,
        };
      }),
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "update_progress",
      payload: draft,
      summaryText: summary,
      card,
      now,
    });
    return { text: t.confirmPrompt(summary), card };
  }

  const draft: DeliverDraft = {
    orderId: order.id,
    orderCode: order.code,
    customerName: order.customer_name,
    product: order.product,
  };
  const summary = t.deliverSummary(order.code, order.customer_name, order.product);
  const card: JobCardData = {
    type: "job_card",
    mode: "draft",
    actionType: "deliver",
    orderId: order.id,
    orderCode: order.code,
    customerName: order.customer_name,
    customerPhone: order.customer_phone,
    product: order.product,
    quantity: order.quantity,
    measurements: order.measurements,
    dueDate: order.due_date,
    status: "Delivered",
    assignments: order.tasks.map((tk) => ({
      stage: tk.stage,
      assigneeName: tk.assignee_name ?? "Unassigned",
      status: "Completed",
      dueDate: tk.due_date,
    })),
  };
  await store.setPendingAction({
    memberId: member.id,
    workshopId: member.workshop_id,
    actionType: "deliver",
    payload: draft,
    summaryText: summary,
    card,
    now,
  });
  return { text: t.confirmPrompt(summary), card };
}

async function answerChatIntent(
  store: KariganStore,
  member: Member,
  ctx: WorkshopContext,
  intent: Extract<Intent, { kind: "chat" }>,
  history: ConversationTurn[],
): Promise<{ text: string; card: MessageCard | null }> {
  const t = getTemplates(member.language);

  if (intent.topic === "greeting") {
    return { text: intent.reply?.trim() || t.greeting(member.name), card: null };
  }
  if (intent.topic === "thanks") {
    return { text: intent.reply?.trim() || t.thanks, card: null };
  }
  if (intent.topic === "general") {
    return { text: intent.reply?.trim() || t.generalChat(member.name), card: null };
  }

  // Grounded workshop Q&A: if Gemini produced a grounded reply in the user's language, use it
  if (intent.reply?.trim()) {
    return { text: intent.reply.trim(), card: null };
  }

  // Deterministic store-backed Q&A fallback (offline / rules / quota-exceeded)
  const aspect = intent.aspect ?? "details";

  if (aspect === "team") {
    const workers = ctx.members.filter((m) => m.role === "worker");
    const teams = ctx.teams.map((tm) => tm.name);
    if (member.role === "leader") {
      const openOrders = (await store.listOrders(member.workshop_id)).filter(
        (o) => o.status !== "Delivered" && o.status !== "Cancelled",
      );
      const taskCounts = new Map<string, number>();
      for (const o of openOrders) {
        for (const tk of o.tasks) {
          if (tk.status === "Completed") continue;
          if (tk.assignee_name) {
            taskCounts.set(tk.assignee_name, (taskCounts.get(tk.assignee_name) ?? 0) + 1);
          }
        }
      }
      const workerParts = workers.map((w) => {
        const count = taskCounts.get(w.name) ?? 0;
        return count === 0 ? `${w.name} (free)` : `${w.name} (${count} open)`;
      });
      const teamSuffix = teams.length > 0 ? ` Teams: ${teams.join(", ")}.` : "";
      return {
        text: workerParts.length > 0 ? `Your team: ${workerParts.join(", ")}.${teamSuffix}` : "No workers added yet.",
        card: null,
      };
    }
    const names = workers.map((w) => w.name);
    return {
      text: names.length > 0 ? `Workshop team: ${names.join(", ")}.` : "No workers listed yet.",
      card: null,
    };
  }

  if (aspect === "customer_phone") {
    if (member.role !== "leader") {
      return { text: t.leaderOnlyAction, card: null };
    }
    let customerName = intent.who ?? intent.target?.customer;
    if (!customerName) {
      const ref: OrderRef = intent.target ?? { code: getMostRecentOrderCode(history) };
      const matches = await findMatchingOrders(store, member.workshop_id, ref);
      customerName = matches[0]?.customer_name;
    }
    if (customerName) {
      const matched = matchEntity(customerName, ctx.customers);
      const cust = matched ? ctx.customers.find((c) => c.id === matched.entity.id) : undefined;
      if (cust?.phone) {
        return { text: `${cust.name}'s phone number is ${cust.phone}.`, card: null };
      }
      if (cust) {
        return { text: `No phone number is saved for ${cust.name} yet.`, card: null };
      }
    }
    return { text: t.noMatchingOrders, card: null };
  }

  if (aspect === "workload" && intent.who) {
    const resolved = resolveWorkerOrTeam(intent.who, ctx);
    const askingSelf = resolved.memberId === member.id;
    if (member.role !== "leader" && !askingSelf) {
      return { text: t.leaderOnlyAction, card: null };
    }
    const openOrders = (await store.listOrders(member.workshop_id)).filter(
      (o) => o.status !== "Delivered" && o.status !== "Cancelled",
    );
    const tasks: Array<{ orderCode: string; customer: string; product: string; stage: string; status: TaskStatus; dueDate: string | null }> = [];
    for (const o of openOrders) {
      for (const tk of o.tasks) {
        if (tk.status === "Completed") continue;
        const hit =
          (resolved.memberId && tk.assignee_member_id === resolved.memberId) ||
          (resolved.teamId && tk.assignee_team_id === resolved.teamId) ||
          tk.assignee_name?.toLowerCase() === resolved.name.toLowerCase();
        if (hit) {
          tasks.push({
            orderCode: o.code,
            customer: o.customer_name,
            product: o.product,
            stage: tk.stage,
            status: tk.status,
            dueDate: tk.due_date ?? o.due_date,
          });
        }
      }
    }
    if (tasks.length === 0) {
      return { text: `${resolved.name} has no open tasks right now.`, card: null };
    }
    const listStr = tasks
      .slice(0, 4)
      .map((tk) => `${tk.stage} on ${tk.orderCode} (${tk.customer}'s ${tk.product}, ${tk.status})`)
      .join("; ");
    return {
      text: `${resolved.name} has ${tasks.length} open ${tasks.length === 1 ? "task" : "tasks"}: ${listStr}.`,
      card: null,
    };
  }

  // Order-focused Q&A (measurements, due_date, assignee, tasks, materials, status, details)
  const ref: OrderRef = {
    code: intent.target?.code ?? (!intent.target?.customer && !intent.target?.product ? getMostRecentOrderCode(history) : undefined),
    customer: intent.target?.customer,
    product: intent.target?.product,
    raw: intent.target?.raw,
  };

  let matches = await findMatchingOrders(store, member.workshop_id, ref);
  if (member.role !== "leader") {
    const myTaskOrderIds = new Set((await store.getMemberTasks(member)).map((tk) => tk.order_id));
    matches = matches.filter((o) => myTaskOrderIds.has(o.id));
  }

  if (matches.length === 0) {
    return { text: t.noMatchingOrders, card: null };
  }

  const order = matches[0];
  const label = `${order.code} (${order.customer_name}'s ${order.product})`;

  if (aspect === "measurements") {
    if (order.measurements.length === 0) {
      return { text: `No measurements are recorded for ${label}.`, card: null };
    }
    const mStr = order.measurements.map((m) => `${m.name} ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(", ");
    return { text: `Measurements for ${label}: ${mStr}.`, card: null };
  }

  if (aspect === "due_date") {
    if (!order.due_date) {
      return { text: `No due date is set for ${label}.`, card: null };
    }
    return { text: `${label} is due on ${formatReadableDate(order.due_date)}.`, card: null };
  }

  if (aspect === "materials") {
    if (!order.materials) {
      return { text: `No materials are recorded for ${label}.`, card: null };
    }
    return { text: `${label} uses ${order.materials}.`, card: null };
  }

  if (aspect === "assignee" || aspect === "tasks") {
    if (order.tasks.length === 0) {
      return { text: `No tasks are assigned yet for ${label}.`, card: null };
    }
    const tStr = order.tasks
      .map((tk) => `${tk.stage} → ${tk.assignee_name ?? "Unassigned"} (${tk.status})`)
      .join(", ");
    return { text: `${label} tasks: ${tStr}.`, card: null };
  }

  if (aspect === "status") {
    const tStr =
      order.tasks.length > 0
        ? ` Tasks: ${order.tasks.map((tk) => `${tk.stage} (${tk.status})`).join(", ")}.`
        : "";
    const dueStr = order.due_date ? ` Due ${formatReadableDate(order.due_date)}.` : "";
    return { text: `${label} is currently ${order.status}.${dueStr}${tStr}`, card: null };
  }

  // Full details
  const parts: string[] = [`${label} — status: ${order.status}`];
  if (order.quantity > 1) parts.push(`qty: ${order.quantity}`);
  if (order.due_date) parts.push(`due: ${formatReadableDate(order.due_date)}`);
  if (order.materials) parts.push(`materials: ${order.materials}`);
  if (order.measurements.length > 0) {
    parts.push(`measurements: ${order.measurements.map((m) => `${m.name} ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(", ")}`);
  }
  if (order.tasks.length > 0) {
    parts.push(`tasks: ${order.tasks.map((tk) => `${tk.stage} → ${tk.assignee_name ?? "Unassigned"} (${tk.status})`).join(", ")}`);
  }
  return { text: parts.join("; ") + ".", card: null };
}

function normalizeToolUnit(raw: unknown): MeasurementUnit | undefined {
  if (typeof raw !== "string") return undefined;
  const r = raw.toLowerCase().trim();
  if (/^(in|inch|inches|")$/.test(r)) return "in";
  if (/^(cm|cms|centimeter|centimeters|centimetre|centimetres)$/.test(r)) return "cm";
  if (/^(ft|foot|feet|')$/.test(r)) return "ft";
  if (/^(m|meter|meters|metre|metres)$/.test(r)) return "m";
  if (/^(mm|millimeter|millimeters|millimetre|millimetres)$/.test(r)) return "mm";
  return undefined;
}

function normalizeToolStatus(raw: unknown): TaskStatus | null {
  if (typeof raw !== "string") return null;
  const r = raw.toLowerCase().trim().replace(/[_-]+/g, " ");
  if (r === "completed" || r === "complete" || r === "done" || r === "finished") return "Completed";
  if (r === "in progress" || r === "started" || r === "ongoing" || r === "working") return "In Progress";
  if (r === "pending" || r === "not started" || r === "open") return "Pending";
  return null;
}

function parseToolMeasurements(raw: unknown): Measurement[] {
  if (!Array.isArray(raw)) return [];
  const out: Measurement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim().toLowerCase() : "";
    const value = Number(obj.value);
    if (!name || !Number.isFinite(value)) continue;
    const unit = normalizeToolUnit(obj.unit);
    out.push({ name, value, unit, raw: `${value}${unit ? ` ${unit}` : ""} ${name}` });
  }
  return out;
}

function createAgentToolExecutor(params: {
  store: KariganStore;
  member: Member;
  ctx: WorkshopContext;
  history: ConversationTurn[];
  timeZone: string;
  todayIso: string;
  now: Date;
}) {
  const { store, member, ctx, history, timeZone, todayIso, now } = params;
  const t = getTemplates(member.language);

  const resolveOrderOrClarify = async (
    intent: Extract<Intent, { kind: "assign_work" | "update_progress" | "deliver" }>,
    ref: OrderRef,
  ): Promise<AgentToolExecutionResult> => {
    let matches = await findMatchingOrders(store, member.workshop_id, ref);
    if (matches.length === 0 && !ref.code && !ref.customer && !ref.product) {
      const recentCode = getMostRecentOrderCode(history);
      if (recentCode) {
        matches = await findMatchingOrders(store, member.workshop_id, { code: recentCode });
      }
    }
    if (matches.length === 0 && intent.kind === "update_progress") {
      const myTasks = await store.getMemberTasks(member);
      const stage = intent.updates[0]?.stage?.toLowerCase();
      const filteredTasks = stage ? myTasks.filter((tk) => tk.stage.toLowerCase() === stage) : myTasks;
      const orderIds = Array.from(new Set(filteredTasks.map((tk) => tk.order_id)));
      matches = (await store.listOrders(member.workshop_id)).filter((o) => orderIds.includes(o.id));
    }

    if (matches.length === 1) {
      const next = await prepareOrderAction(store, member, ctx, intent, matches[0], now);
      return {
        result: { ok: true, status: "pending_confirmation", summary: next.text, orderCode: matches[0].code },
        card: next.card,
        fallbackText: next.text,
      };
    }

    const candidates = (
      matches.length > 1
        ? matches
        : (await store.listOrders(member.workshop_id)).filter(
            (o) => o.status !== "Delivered" && o.status !== "Cancelled",
          )
    ).slice(0, 5);

    if (candidates.length === 0) {
      return {
        result: { ok: false, reason: "no_matching_orders" },
        card: null,
        fallbackText: t.noMatchingOrders,
      };
    }

    const optionsText = candidates.map((o, idx) => `${idx + 1}: ${o.code} ${o.customer_name}'s ${o.product}`).join("; ");
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askWhichOrder(optionsText),
      options: candidates.map((o) => ({
        label: `${o.code} · ${o.customer_name}'s ${o.product}`,
        sublabel: o.due_date ? `Due ${o.due_date}` : o.status,
        utterance: o.code,
      })),
    };
    const choiceDraft: ClarifyOrderChoiceDraft = {
      originalIntent: intent,
      candidates: candidates.map((o) => ({
        orderId: o.id,
        code: o.code,
        customerName: o.customer_name,
        product: o.product,
      })),
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_order_choice",
      payload: choiceDraft,
      summaryText: card.question,
      card,
      now,
    });
    return {
      result: {
        ok: true,
        status: "needs_clarification",
        question: card.question,
        candidates: choiceDraft.candidates.map((c) => `${c.code} (${c.customerName}'s ${c.product})`),
      },
      card,
      fallbackText: card.question,
    };
  };

  return async (name: AgentToolName, args: Record<string, unknown>): Promise<AgentToolExecutionResult> => {
    const leaderOnlyTools = new Set<AgentToolName>([
      "draft_create_order",
      "draft_assign_work",
      "draft_deliver_order",
      "get_summary",
    ]);
    if (member.role !== "leader" && leaderOnlyTools.has(name)) {
      return {
        result: { ok: false, error: "leader_only", message: t.leaderOnlyAction },
        card: null,
        fallbackText: t.leaderOnlyAction,
        rbacBlocked: true,
      };
    }

    if (name === "draft_create_order") {
      const rawAssignments = Array.isArray(args.assignments) ? args.assignments : [];
      const assignments = rawAssignments
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object" && a.stage && a.assignee))
        .map((a) => {
          const assigneeRaw = String(a.assignee).trim();
          const res = resolveWorkerOrTeam(assigneeRaw, ctx);
          return {
            stage: String(a.stage).trim().toLowerCase(),
            assigneeRaw,
            assigneeName: res.name,
            assigneeMemberId: res.memberId,
            assigneeTeamId: res.teamId,
            certain: res.certain,
          };
        });

      const dueDate =
        typeof args.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
          ? args.dueDate.trim()
          : typeof args.dueDate === "string"
            ? (resolveDateExpr(args.dueDate, now, timeZone)?.isoDate ?? null)
            : null;

      const specs: Record<string, string> = {};
      if (args.specs && typeof args.specs === "object" && !Array.isArray(args.specs)) {
        for (const [k, v] of Object.entries(args.specs as Record<string, unknown>)) {
          if (v !== undefined && v !== null) specs[k] = String(v);
        }
      }

      const qtyNum = Number(args.quantity);
      const draft: CreateOrderDraft = {
        customer: typeof args.customer === "string" && args.customer.trim() ? args.customer.trim() : undefined,
        product: typeof args.product === "string" && args.product.trim() ? args.product.trim() : undefined,
        quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? Math.round(qtyNum) : 1,
        materials: typeof args.materials === "string" && args.materials.trim() ? args.materials.trim() : null,
        specs,
        measurements: parseToolMeasurements(args.measurements),
        dueDate,
        assignments,
      };
      const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
      const latestPending = await store.getPendingAction(member.id, now);
      return {
        result: {
          ok: true,
          status: latestPending?.action_type === "create_order" ? "pending_confirmation" : "needs_clarification",
          prompt: next.text,
          awaitingField: draft.awaitingField ?? null,
        },
        card: next.card,
        fallbackText: next.text,
      };
    }

    if (name === "update_pending_draft") {
      const latestPending = await store.getPendingAction(member.id, now);
      if (!latestPending) {
        return {
          result: { ok: false, reason: "no_pending_action" },
          card: null,
          fallbackText: t.nothingPending,
        };
      }

      if (latestPending.action_type === "create_order" || latestPending.action_type === "clarify_create_order") {
        const draft = latestPending.payload as CreateOrderDraft;
        if (typeof args.customer === "string" && args.customer.trim()) draft.customer = args.customer.trim();
        if (typeof args.product === "string" && args.product.trim()) draft.product = args.product.trim();
        const qtyNum = Number(args.quantity);
        if (Number.isFinite(qtyNum) && qtyNum > 0) draft.quantity = Math.round(qtyNum);
        if (typeof args.materials === "string" && args.materials.trim()) draft.materials = args.materials.trim();
        if (typeof args.dueDate === "string" && args.dueDate.trim()) {
          draft.dueDate = /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
            ? args.dueDate.trim()
            : (resolveDateExpr(args.dueDate, now, timeZone)?.isoDate ?? draft.dueDate);
        }
        const unit = normalizeToolUnit(args.unit);
        if (unit) {
          draft.measurements = draft.measurements.map((m) => ({ ...m, unit }));
        }
        const patchedMeasurements = parseToolMeasurements(args.measurements);
        for (const pm of patchedMeasurements) {
          const idx = draft.measurements.findIndex((m) => m.name === pm.name);
          if (idx >= 0) {
            draft.measurements[idx] = { ...draft.measurements[idx], value: pm.value, unit: pm.unit ?? draft.measurements[idx].unit };
          } else {
            draft.measurements.push(pm);
          }
        }
        if (typeof args.assignee === "string" && args.assignee.trim()) {
          const assigneeRaw = args.assignee.trim();
          const res = resolveWorkerOrTeam(assigneeRaw, ctx);
          if (draft.awaitingField === "worker" && draft.unknownWorkerIndex !== undefined && draft.assignments[draft.unknownWorkerIndex]) {
            draft.assignments[draft.unknownWorkerIndex] = {
              ...draft.assignments[draft.unknownWorkerIndex],
              assigneeName: res.name,
              assigneeMemberId: res.memberId,
              assigneeTeamId: res.teamId,
              certain: res.certain,
            };
          } else {
            const targetStage = (typeof args.stage === "string" && args.stage.trim() ? args.stage.trim().toLowerCase() : undefined) ?? draft.assignments[0]?.stage ?? "work";
            const existingIdx = draft.assignments.findIndex((a) => a.stage.toLowerCase() === targetStage.toLowerCase());
            const updatedAssignment = {
              stage: targetStage,
              assigneeRaw,
              assigneeName: res.name,
              assigneeMemberId: res.memberId,
              assigneeTeamId: res.teamId,
              certain: res.certain,
            };
            if (existingIdx >= 0) draft.assignments[existingIdx] = updatedAssignment;
            else draft.assignments.push(updatedAssignment);
          }
        }
        const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
        const updatedPending = await store.getPendingAction(member.id, now);
        return {
          result: {
            ok: true,
            status: updatedPending?.action_type === "create_order" ? "pending_confirmation" : "needs_clarification",
            prompt: next.text,
            awaitingField: draft.awaitingField ?? null,
          },
          card: next.card,
          fallbackText: next.text,
        };
      }

      if (latestPending.action_type === "assign_work" || latestPending.action_type === "clarify_assign_work") {
        const isClarify = latestPending.action_type === "clarify_assign_work";
        const draft = latestPending.payload as AssignWorkDraft | ClarifyAssignWorkDraft;
        const fullOrder = await store.getOrderById(member.workshop_id, draft.orderId);
        if (!fullOrder) {
          return { result: { ok: false, reason: "order_not_found" }, card: null, fallbackText: t.noMatchingOrders };
        }
        const nextAssignee =
          typeof args.assignee === "string" && args.assignee.trim()
            ? args.assignee.trim()
            : isClarify
              ? ""
              : (draft as AssignWorkDraft).assigneeName;
        if (!nextAssignee) {
          return {
            result: { ok: false, reason: "missing_assignee" },
            card: latestPending.card,
            fallbackText: latestPending.summary_text,
          };
        }
        const nextStage =
          typeof args.stage === "string" && args.stage.trim() ? args.stage.trim().toLowerCase() : draft.stage;
        const nextDue =
          typeof args.dueDate === "string" && args.dueDate.trim()
            ? (/^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
                ? args.dueDate.trim()
                : (resolveDateExpr(args.dueDate, now, timeZone)?.isoDate ?? draft.dueDate))
            : draft.dueDate;
        const next = await prepareOrderAction(
          store,
          member,
          ctx,
          {
            kind: "assign_work",
            target: { code: fullOrder.code },
            stage: nextStage,
            assignee: { value: nextAssignee, raw: nextAssignee, certain: true },
            due: nextDue ? { value: { isoDate: nextDue, raw: nextDue }, raw: nextDue, certain: true } : undefined,
          },
          fullOrder,
          now,
        );
        return {
          result: { ok: true, status: "pending_confirmation", prompt: next.text },
          card: next.card,
          fallbackText: next.text,
        };
      }

      if (latestPending.action_type === "clarify_order_choice") {
        const choiceDraft = latestPending.payload as ClarifyOrderChoiceDraft;
        const codeArg = typeof args.orderCode === "string" ? args.orderCode.toLowerCase().trim() : "";
        const custArg = typeof args.customer === "string" ? args.customer.toLowerCase().trim() : "";
        const prodArg = typeof args.product === "string" ? args.product.toLowerCase().trim() : "";
        const picked = choiceDraft.candidates.find(
          (c) =>
            (codeArg && c.code.toLowerCase() === codeArg) ||
            (custArg && c.customerName.toLowerCase().includes(custArg)) ||
            (prodArg && c.product.toLowerCase().includes(prodArg)),
        );
        if (!picked) {
          return {
            result: { ok: false, reason: "order_choice_not_matched" },
            card: latestPending.card,
            fallbackText: latestPending.summary_text,
          };
        }
        await store.clearPendingAction(member.id);
        const fullOrder = await store.getOrderById(member.workshop_id, picked.orderId);
        if (
          fullOrder &&
          (choiceDraft.originalIntent.kind === "assign_work" ||
            choiceDraft.originalIntent.kind === "update_progress" ||
            choiceDraft.originalIntent.kind === "deliver")
        ) {
          const next = await prepareOrderAction(store, member, ctx, choiceDraft.originalIntent, fullOrder, now);
          return {
            result: { ok: true, status: "pending_confirmation", prompt: next.text, orderCode: fullOrder.code },
            card: next.card,
            fallbackText: next.text,
          };
        }
      }

      return {
        result: { ok: false, reason: "unsupported_pending_type" },
        card: latestPending.card,
        fallbackText: latestPending.summary_text,
      };
    }

    if (name === "confirm_pending_action") {
      const latestPending = await store.getPendingAction(member.id, now);
      if (!latestPending) {
        return {
          result: { ok: false, reason: "no_pending_action" },
          card: null,
          fallbackText: t.nothingPending,
        };
      }
      if (latestPending.action_type.startsWith("clarify_")) {
        return {
          result: {
            ok: false,
            reason: "clarification_incomplete",
            question: latestPending.summary_text,
          },
          card: latestPending.card,
          fallbackText: latestPending.summary_text,
        };
      }
      const exec = await executePendingAction(store, member, latestPending, now);
      return {
        result: { ok: true, status: "saved", message: exec.text },
        card: exec.card,
        fallbackText: exec.text,
      };
    }

    if (name === "cancel_pending_action") {
      const latestPending = await store.getPendingAction(member.id, now);
      if (!latestPending) {
        return {
          result: { ok: false, reason: "no_pending_action" },
          card: null,
          fallbackText: t.nothingPending,
        };
      }
      await store.clearPendingAction(member.id);
      return {
        result: { ok: true, status: "cancelled", message: t.cancelled },
        card: null,
        fallbackText: t.cancelled,
      };
    }

    if (name === "draft_assign_work") {
      const assigneeRaw = typeof args.assignee === "string" ? args.assignee.trim() : "";
      if (!assigneeRaw) {
        return { result: { ok: false, reason: "missing_assignee" }, card: null };
      }
      const dueDate =
        typeof args.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
          ? args.dueDate.trim()
          : typeof args.dueDate === "string"
            ? (resolveDateExpr(args.dueDate, now, timeZone)?.isoDate ?? undefined)
            : undefined;
      const ref: OrderRef = {
        code: typeof args.orderCode === "string" ? args.orderCode.trim() : undefined,
        customer: typeof args.customer === "string" ? args.customer.trim() : undefined,
        product: typeof args.product === "string" ? args.product.trim() : undefined,
      };
      return resolveOrderOrClarify(
        {
          kind: "assign_work",
          target: ref,
          stage: typeof args.stage === "string" && args.stage.trim() ? args.stage.trim().toLowerCase() : undefined,
          assignee: { value: assigneeRaw, raw: assigneeRaw, certain: true },
          due: dueDate ? { value: { isoDate: dueDate, raw: dueDate }, raw: dueDate, certain: true } : undefined,
        },
        ref,
      );
    }

    if (name === "draft_update_progress") {
      const rawUpdates = Array.isArray(args.updates) ? args.updates : [];
      const ref: OrderRef = {
        code: typeof args.orderCode === "string" ? args.orderCode.trim() : undefined,
        customer: typeof args.customer === "string" ? args.customer.trim() : undefined,
        product: typeof args.product === "string" ? args.product.trim() : undefined,
      };
      const updates = rawUpdates
        .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === "object"))
        .map((u) => {
          const status = normalizeToolStatus(u.status);
          if (!status) return null;
          return {
            target: ref,
            stage: typeof u.stage === "string" && u.stage.trim() ? u.stage.trim().toLowerCase() : undefined,
            status,
          };
        })
        .filter((u): u is NonNullable<typeof u> => Boolean(u));

      if (updates.length === 0) {
        return { result: { ok: false, reason: "missing_status" }, card: null };
      }
      return resolveOrderOrClarify({ kind: "update_progress", updates }, ref);
    }

    if (name === "draft_deliver_order") {
      const ref: OrderRef = {
        code: typeof args.orderCode === "string" ? args.orderCode.trim() : undefined,
        customer: typeof args.customer === "string" ? args.customer.trim() : undefined,
        product: typeof args.product === "string" ? args.product.trim() : undefined,
      };
      return resolveOrderOrClarify({ kind: "deliver", target: ref }, ref);
    }

    if (name === "get_my_tasks" || (name === "query_orders" && (args.scope === "my_tasks" || member.role !== "leader"))) {
      const tasks = await store.getMemberTasks(member);
      if (tasks.length === 0) {
        return { result: { ok: true, count: 0, tasks: [] }, card: null, fallbackText: t.noTasks };
      }
      const card: TaskListCardData = {
        type: "task_list",
        title: `${member.name}'s Tasks (${tasks.length})`,
        tasks: tasks.map((tk) => ({
          id: tk.id,
          orderCode: tk.order_code ?? "",
          customerName: tk.customer_name ?? "",
          product: tk.order_product ?? "",
          stage: tk.stage,
          assigneeName: tk.assignee_name ?? member.name,
          dueDate: tk.due_date,
          status: tk.status,
          measurements: tk.order_measurements ?? [],
        })),
      };
      const first = card.tasks[0];
      const measStr =
        first.measurements.length > 0
          ? ` — ${first.measurements.map((m) => `${m.name} ${m.value} ${m.unit ?? ""}`).join(", ")}`
          : "";
      const firstLine = `${first.stage} for ${first.customerName}'s ${first.product}${measStr}${first.dueDate ? `, due ${formatReadableDate(first.dueDate)}` : ""}`;
      return {
        result: {
          ok: true,
          count: tasks.length,
          tasks: card.tasks.slice(0, 5).map((tk) => ({
            orderCode: tk.orderCode,
            customer: tk.customerName,
            product: tk.product,
            stage: tk.stage,
            status: tk.status,
            dueDate: tk.dueDate,
          })),
        },
        card,
        fallbackText: t.tasksReadout(tasks.length, firstLine),
      };
    }

    if (name === "query_orders") {
      const scope = typeof args.scope === "string" ? args.scope : "pending";
      const period = typeof args.period === "string" ? args.period : "today";
      const search = typeof args.search === "string" && args.search.trim() ? args.search.trim() : undefined;
      const allOrders = (await store.listOrders(member.workshop_id, { search })).filter(
        (o) => o.status !== "Cancelled",
      );
      let filtered = allOrders;
      if (scope === "overdue") {
        filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed" && o.due_date && o.due_date < todayIso);
      } else if (scope === "urgent") {
        const twoDays = addDaysIso(now, 2, timeZone);
        filtered = allOrders.filter((o) => o.status !== "Delivered" && (o.priority === "high" || (o.due_date && o.due_date <= twoDays)));
      } else if (scope === "pending") {
        filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed");
      } else if (scope === "deliveries") {
        const days = period === "week" ? 7 : period === "tomorrow" ? 1 : 0;
        const maxDate = addDaysIso(now, days, timeZone);
        filtered = allOrders.filter((o) => o.status !== "Delivered" && o.due_date && o.due_date <= maxDate);
      }
      if (filtered.length === 0) {
        return { result: { ok: true, count: 0, orders: [] }, card: null, fallbackText: t.noMatchingOrders };
      }
      const card: TaskListCardData = {
        type: "task_list",
        title: `Matching Orders (${filtered.length})`,
        tasks: filtered.map((o) => ({
          id: o.id,
          orderCode: o.code,
          customerName: o.customer_name,
          product: o.product,
          stage: o.status,
          assigneeName: o.tasks.map((tk) => tk.assignee_name).filter(Boolean).join(", ") || "Unassigned",
          dueDate: o.due_date,
          status: o.status === "Completed" || o.status === "Delivered" ? "Completed" : o.status === "In Progress" ? "In Progress" : "Pending",
          measurements: o.measurements,
        })),
      };
      const summaryText = filtered
        .slice(0, 3)
        .map((o) => `${o.code}: ${o.customer_name}'s ${o.product} (${o.status})`)
        .join("; ");
      return {
        result: {
          ok: true,
          count: filtered.length,
          orders: filtered.slice(0, 5).map((o) => ({
            code: o.code,
            customer: o.customer_name,
            product: o.product,
            status: o.status,
            dueDate: o.due_date,
          })),
        },
        card,
        fallbackText: t.ordersFound(filtered.length, summaryText),
      };
    }

    if (name === "get_summary") {
      const period: "today" | "week" = args.period === "week" ? "week" : "today";
      const summaryCard = await store.getWorkshopSummary(member.workshop_id, period, now);
      return {
        result: { ok: true, summary: summaryCard },
        card: summaryCard,
        fallbackText: t.summaryReadout(summaryCard),
      };
    }

    if (name === "switch_language") {
      const lang = typeof args.language === "string" ? args.language.trim().toLowerCase() : "";
      if (lang === "en" || lang === "hi" || lang === "ta" || lang === "kn" || lang === "te" || lang === "ml") {
        await store.updateMember(member.id, member.workshop_id, { language: lang });
        const newTemplates = getTemplates(lang);
        const msg = newTemplates.languageSwitched(LANG_LABELS[lang].name);
        return {
          result: { ok: true, language: lang, languageName: LANG_LABELS[lang].name },
          card: null,
          language: lang,
          fallbackText: msg,
        };
      }
      return { result: { ok: false, reason: "invalid_language" }, card: null };
    }

    return { result: { ok: false, reason: "unknown_tool" }, card: null };
  };
}

export async function handleUtterance(
  store: KariganStore,
  memberId: string,
  text: string,
  meta: UtteranceMeta = {},
): Promise<DialogueResult> {
  const now = meta.now ?? new Date();
  const member = await store.getMember(memberId);
  if (!member) throw new Error(`Member not found: ${memberId}`);

  const workshop = await store.getWorkshop(member.workshop_id);
  const timeZone = workshop?.timezone ?? DEFAULT_TIMEZONE;
  const todayIso = getTodayIso(now, timeZone);

  const t = getTemplates(member.language);
  const recentPage = await store.listMessages(member.id, { limit: 10 });
  const history = buildConversationHistory(recentPage.messages);

  const userMsg = await store.saveMessage({
    workshopId: member.workshop_id,
    memberId: member.id,
    role: "user",
    text,
    card: null,
    language: member.language,
    confidence: meta.confidence ?? null,
    sttEngine: meta.engine ?? "text",
    now,
  });

  const reply = async (
    replyText: string,
    card: MessageCard | null,
    nluEngine: "gemini" | "rules" | "gate",
    lang: Lang = member.language,
    quotaExceeded = false,
  ): Promise<DialogueResult> => {
    const assistantMsg = await store.saveMessage({
      workshopId: member.workshop_id,
      memberId: member.id,
      role: "assistant",
      text: replyText,
      card,
      language: lang,
      confidence: null,
      sttEngine: null,
      now: new Date(now.getTime() + 1),
    });
    return {
      text: replyText,
      language: lang,
      card,
      nluEngine,
      userMessageId: userMsg.id,
      assistantMessageId: assistantMsg.id,
      quotaExceeded,
    };
  };

  // 1. Confidence / SNR gate
  if ((meta.confidence !== undefined && meta.confidence < 0.55) || (meta.snr !== undefined && meta.snr < 3)) {
    return reply(t.lowConfidence, null, "gate");
  }

  // Per-workshop daily AI quota check (gracefully falls back to rules if exceeded)
  let quotaExceeded = false;
  if (!meta.skipQuotaCheck) {
    const usage = await store.getDailyUsage(member.workshop_id, todayIso);
    if (usage.remaining <= 0) {
      quotaExceeded = true;
    }
  }

  const ctx = await store.buildWorkshopContext(member.workshop_id, member.language);
  const pending = await store.getPendingAction(member.id, now);

  // 1b. Gemini tool-calling conversational agent (primary path when Gemini is configured & within quota)
  let agentAttempted = false;
  if (!quotaExceeded && (meta.geminiClient !== undefined ? Boolean(meta.geminiClient) : isGeminiEnabled())) {
    agentAttempted = true;
    const executeTool = createAgentToolExecutor({
      store,
      member,
      ctx,
      history,
      timeZone,
      todayIso,
      now,
    });
    const agentRes = await runGeminiAgent({
      client: meta.geminiClient,
      text,
      ctx,
      member,
      pending,
      history,
      timeZone,
      now,
      executeTool,
    });
    if (agentRes) {
      if (!meta.skipQuotaCheck) {
        await store.incrementDailyUsage(member.workshop_id, todayIso, "nlu");
      }
      return reply(agentRes.text, agentRes.card, agentRes.nluEngine, agentRes.language, quotaExceeded);
    }
  }

  const pendingPayload = pending?.payload as Record<string, unknown> | undefined;
  const pendingAwaitingField =
    pendingPayload && typeof pendingPayload.awaitingField === "string" ? pendingPayload.awaitingField : undefined;

  const { intent, engine } = await parseUtterance(text, ctx, {
    now,
    pendingSummary: pending?.summary_text ?? null,
    pendingAction: pending
      ? {
          actionType: pending.action_type,
          summaryText: pending.summary_text,
          awaitingField: pendingAwaitingField,
        }
      : null,
    skipGemini: quotaExceeded || agentAttempted,
    timeZone,
    history,
    speaker: { name: member.name, role: member.role },
  });

  if (engine === "gemini" && !meta.skipQuotaCheck) {
    await store.incrementDailyUsage(member.workshop_id, todayIso, "nlu");
  }

  // 2. Handle out-of-scope messages before pending clarification can consume them as field values
  if (intent.kind === "out_of_scope") {
    return reply(t.outOfScopeText, null, engine, member.language, quotaExceeded);
  }

  // 3. Handle pending action (confirm / deny / correction / clarification answer)
  // Allow side-questions (chat/help/query) to be answered without clobbering the pending action
  const isSideQuestion =
    intent.kind === "chat" || intent.kind === "help" || intent.kind === "query" || intent.kind === "switch_language";

  if (pending && !isSideQuestion) {
    if (intent.kind === "deny") {
      await store.clearPendingAction(member.id);
      return reply(t.cancelled, null, engine, member.language, quotaExceeded);
    }

    if (pending.action_type === "clarify_create_order") {
      const draft = pending.payload as CreateOrderDraft;
      if (intent.kind === "confirm") {
        // Don't swallow "save kar do" / "yes" as a missing customer/product/worker value; re-prompt for missing field
        const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
        return reply(next.text, next.card, engine, member.language, quotaExceeded);
      }
      if (draft.awaitingField === "unit") {
        const unitMatch = text.match(/\b(in|inch|inches|cm|centimet(?:er|re)s?|ft|foot|feet|m|met(?:er|re)s?|mm)\b/i);
        const unitMap: Record<string, MeasurementUnit> = {
          in: "in", inch: "in", inches: "in",
          cm: "cm", centimeter: "cm", centimeters: "cm", centimetre: "cm", centimetres: "cm",
          ft: "ft", foot: "ft", feet: "ft",
          m: "m", meter: "m", meters: "m", metre: "m", metres: "m",
          mm: "mm",
        };
        const unit = unitMatch ? unitMap[unitMatch[1].toLowerCase()] : undefined;
        if (unit) {
          draft.measurements = draft.measurements.map((m) => ({ ...m, unit: m.unit ?? unit }));
          const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
          return reply(next.text, next.card, engine, member.language, quotaExceeded);
        }
      } else if (draft.awaitingField === "worker" && draft.unknownWorkerIndex !== undefined) {
        const resolved = resolveWorkerOrTeam(text.trim(), ctx);
        if (resolved.certain) {
          draft.assignments[draft.unknownWorkerIndex] = {
            ...draft.assignments[draft.unknownWorkerIndex],
            assigneeName: resolved.name,
            assigneeMemberId: resolved.memberId,
            assigneeTeamId: resolved.teamId,
            certain: true,
          };
          const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
          return reply(next.text, next.card, engine, member.language, quotaExceeded);
        }
      } else if (draft.awaitingField === "customer") {
        draft.customer = cleanClarifyAnswer(text, "customer");
        const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
        return reply(next.text, next.card, engine, member.language, quotaExceeded);
      } else if (draft.awaitingField === "product") {
        draft.product = cleanClarifyAnswer(text, "product");
        const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
        return reply(next.text, next.card, engine, member.language, quotaExceeded);
      } else if (draft.awaitingField === "due") {
        const d = resolveDateExpr(text, now, timeZone);
        if (d) {
          draft.dueDate = d.isoDate;
          const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
          return reply(next.text, next.card, engine, member.language, quotaExceeded);
        }
      }
    }

    if (pending.action_type === "clarify_assign_work") {
      if (intent.kind === "confirm") {
        return reply(pending.summary_text, pending.card, engine, member.language, quotaExceeded);
      }
      const clarifyDraft = pending.payload as ClarifyAssignWorkDraft;
      const resolved = resolveWorkerOrTeam(text.trim(), ctx);
      if (resolved.certain) {
        await store.clearPendingAction(member.id);
        const fullOrder = await store.getOrderById(member.workshop_id, clarifyDraft.orderId);
        if (fullOrder) {
          const next = await prepareOrderAction(
            store,
            member,
            ctx,
            {
              kind: "assign_work",
              target: { code: fullOrder.code },
              stage: clarifyDraft.stage,
              assignee: { value: resolved.name, raw: resolved.name, certain: true },
              due: clarifyDraft.dueDate
                ? { value: { isoDate: clarifyDraft.dueDate, raw: clarifyDraft.dueDate }, raw: clarifyDraft.dueDate, certain: true }
                : undefined,
            },
            fullOrder,
            now,
          );
          return reply(next.text, next.card, engine, member.language, quotaExceeded);
        }
      }
    }

    if (pending.action_type === "clarify_order_choice") {
      if (intent.kind === "confirm") {
        return reply(pending.summary_text, pending.card, engine, member.language, quotaExceeded);
      }
      const choiceDraft = pending.payload as ClarifyOrderChoiceDraft;
      const lowerText = text.toLowerCase();
      let picked = choiceDraft.candidates.find(
        (c) =>
          lowerText.includes(c.code.toLowerCase()) ||
          lowerText.includes(c.customerName.toLowerCase()),
      );
      if (!picked) {
        const byProduct = choiceDraft.candidates.filter((c) => lowerText.includes(c.product.toLowerCase()));
        if (byProduct.length === 1) picked = byProduct[0];
      }
      if (!picked && /\b(first|1|1st|one)\b/i.test(text)) picked = choiceDraft.candidates[0];
      if (!picked && /\b(second|2|2nd|two)\b/i.test(text)) picked = choiceDraft.candidates[1];
      if (!picked && /\b(third|3|3rd|three)\b/i.test(text)) picked = choiceDraft.candidates[2];
      if (!picked && /\b(fourth|4|4th|four)\b/i.test(text)) picked = choiceDraft.candidates[3];
      if (!picked && /\b(fifth|5|5th|five)\b/i.test(text)) picked = choiceDraft.candidates[4];
      if (picked) {
        await store.clearPendingAction(member.id);
        const fullOrder = await store.getOrderById(member.workshop_id, picked.orderId);
        if (
          fullOrder &&
          (choiceDraft.originalIntent.kind === "assign_work" ||
            choiceDraft.originalIntent.kind === "update_progress" ||
            choiceDraft.originalIntent.kind === "deliver")
        ) {
          const next = await prepareOrderAction(store, member, ctx, choiceDraft.originalIntent, fullOrder, now);
          return reply(next.text, next.card, engine, member.language, quotaExceeded);
        }
      }
    }

    if (intent.kind === "confirm" && !pending.action_type.startsWith("clarify_")) {
      const exec = await executePendingAction(store, member, pending, now);
      return reply(exec.text, exec.card, engine, member.language, quotaExceeded);
    }

    if (intent.kind === "correction" && pending.action_type === "create_order") {
      const draft = pending.payload as CreateOrderDraft;
      if (intent.patch.customer) draft.customer = intent.patch.customer;
      if (intent.patch.product) draft.product = intent.patch.product;
      if (intent.patch.quantity) draft.quantity = intent.patch.quantity;
      if (intent.patch.materials) draft.materials = intent.patch.materials;
      if (intent.patch.due) draft.dueDate = intent.patch.due.isoDate;
      if (intent.patch.unit) {
        draft.measurements = draft.measurements.map((m) => ({ ...m, unit: intent.patch.unit }));
      }
      if (intent.patch.assignee) {
        const res = resolveWorkerOrTeam(intent.patch.assignee, ctx);
        const targetStage = intent.patch.stage ?? draft.assignments[0]?.stage ?? "work";
        const existingIdx = draft.assignments.findIndex((a) => a.stage.toLowerCase() === targetStage.toLowerCase());
        const updatedAssignment = {
          stage: targetStage,
          assigneeRaw: intent.patch.assignee,
          assigneeName: res.name,
          assigneeMemberId: res.memberId,
          assigneeTeamId: res.teamId,
          certain: res.certain,
        };
        if (existingIdx >= 0) {
          draft.assignments[existingIdx] = updatedAssignment;
        } else {
          draft.assignments.push(updatedAssignment);
        }
      }
      const patchedMeasurements = intent.patch.measurements ?? extractMeasurements(text);
      for (const pm of patchedMeasurements) {
        const idx = draft.measurements.findIndex((m) => m.name === pm.name);
        if (idx >= 0) {
          draft.measurements[idx] = { ...draft.measurements[idx], value: pm.value, unit: pm.unit ?? draft.measurements[idx].unit };
        } else {
          draft.measurements.push(pm);
        }
      }
      const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
      return reply(next.text, next.card, engine, member.language, quotaExceeded);
    }

    if (intent.kind === "correction" && pending.action_type === "assign_work") {
      const draft = pending.payload as AssignWorkDraft;
      const fullOrder = await store.getOrderById(member.workshop_id, draft.orderId);
      if (fullOrder) {
        const nextAssignee = intent.patch.assignee ?? draft.assigneeName;
        const nextStage = intent.patch.stage ?? draft.stage;
        const nextDue = intent.patch.due?.isoDate ?? draft.dueDate;
        const next = await prepareOrderAction(
          store,
          member,
          ctx,
          {
            kind: "assign_work",
            target: { code: fullOrder.code },
            stage: nextStage,
            assignee: { value: nextAssignee, raw: nextAssignee, certain: true },
            due: nextDue ? { value: { isoDate: nextDue, raw: nextDue }, raw: nextDue, certain: true } : undefined,
          },
          fullOrder,
          now,
        );
        return reply(next.text, next.card, engine, member.language, quotaExceeded);
      }
    }
  }

  // 4. Dispatch fresh intents
  if (intent.kind === "confirm" || intent.kind === "deny") {
    return reply(t.nothingPending, null, engine, member.language, quotaExceeded);
  }

  if (intent.kind === "switch_language") {
    await store.updateMember(member.id, member.workshop_id, { language: intent.language });
    const newTemplates = getTemplates(intent.language);
    return reply(newTemplates.languageSwitched(LANG_LABELS[intent.language].name), null, engine, intent.language, quotaExceeded);
  }

  if (intent.kind === "help") {
    return reply(t.helpText, null, engine, member.language, quotaExceeded);
  }

  if (intent.kind === "chat") {
    const ans = await answerChatIntent(store, member, ctx, intent, history);
    return reply(ans.text, ans.card, engine, member.language, quotaExceeded);
  }

  // RBAC: Leader-only intents
  const leaderOnlyIntents = new Set(["create_order", "assign_work", "deliver", "summary"]);
  if (member.role !== "leader" && leaderOnlyIntents.has(intent.kind)) {
    return reply(t.leaderOnlyAction, null, "gate", member.language, quotaExceeded);
  }

  if (intent.kind === "summary") {
    const summaryCard = await store.getWorkshopSummary(member.workshop_id, intent.period, now);
    return reply(t.summaryReadout(summaryCard), summaryCard, engine, member.language, quotaExceeded);
  }

  if (intent.kind === "query") {
    if (intent.scope === "my_tasks" || member.role !== "leader") {
      const tasks = await store.getMemberTasks(member);
      if (tasks.length === 0) return reply(t.noTasks, null, engine, member.language, quotaExceeded);
      const card: TaskListCardData = {
        type: "task_list",
        title: `${member.name}'s Tasks (${tasks.length})`,
        tasks: tasks.map((tk) => ({
          id: tk.id,
          orderCode: tk.order_code ?? "",
          customerName: tk.customer_name ?? "",
          product: tk.order_product ?? "",
          stage: tk.stage,
          assigneeName: tk.assignee_name ?? member.name,
          dueDate: tk.due_date,
          status: tk.status,
          measurements: tk.order_measurements ?? [],
        })),
      };
      const first = card.tasks[0];
      const measStr =
        first.measurements.length > 0
          ? ` — ${first.measurements.map((m) => `${m.name} ${m.value} ${m.unit ?? ""}`).join(", ")}`
          : "";
      const firstLine = `${first.stage} for ${first.customerName}'s ${first.product}${measStr}${first.dueDate ? `, due ${formatReadableDate(first.dueDate)}` : ""}`;
      return reply(t.tasksReadout(tasks.length, firstLine), card, engine, member.language, quotaExceeded);
    }

    const allOrders = (await store.listOrders(member.workshop_id, { search: intent.search })).filter(
      (o) => o.status !== "Cancelled",
    );
    let filtered = allOrders;
    if (intent.scope === "overdue") {
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed" && o.due_date && o.due_date < todayIso);
    } else if (intent.scope === "urgent") {
      const twoDays = addDaysIso(now, 2, timeZone);
      filtered = allOrders.filter((o) => o.status !== "Delivered" && (o.priority === "high" || (o.due_date && o.due_date <= twoDays)));
    } else if (intent.scope === "pending") {
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed");
    } else if (intent.scope === "deliveries") {
      const days = intent.period === "week" ? 7 : intent.period === "tomorrow" ? 1 : 0;
      const maxDate = addDaysIso(now, days, timeZone);
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.due_date && o.due_date <= maxDate);
    }

    if (filtered.length === 0) {
      return reply(t.noMatchingOrders, null, engine, member.language, quotaExceeded);
    }

    const card: TaskListCardData = {
      type: "task_list",
      title: `Matching Orders (${filtered.length})`,
      tasks: filtered.map((o) => ({
        id: o.id,
        orderCode: o.code,
        customerName: o.customer_name,
        product: o.product,
        stage: o.status,
        assigneeName: o.tasks.map((tk) => tk.assignee_name).filter(Boolean).join(", ") || "Unassigned",
        dueDate: o.due_date,
        status: o.status === "Completed" || o.status === "Delivered" ? "Completed" : o.status === "In Progress" ? "In Progress" : "Pending",
        measurements: o.measurements,
      })),
    };
    const summaryText = filtered
      .slice(0, 3)
      .map((o) => `${o.code}: ${o.customer_name}'s ${o.product} (${o.status})`)
      .join("; ");
    return reply(t.ordersFound(filtered.length, summaryText), card, engine, member.language, quotaExceeded);
  }

  if (intent.kind === "create_order") {
    const draft: CreateOrderDraft = {
      customer: intent.customer?.value,
      product: intent.product?.value,
      quantity: intent.quantity?.value ?? 1,
      materials: intent.materials?.value ?? null,
      specs: intent.specs ?? {},
      measurements: intent.measurements ?? [],
      dueDate: intent.due?.value.isoDate ?? null,
      assignments: intent.assignments.map((a) => {
        const res = resolveWorkerOrTeam(a.assignee.raw, ctx);
        return {
          stage: a.stage,
          assigneeRaw: a.assignee.raw,
          assigneeName: res.name,
          assigneeMemberId: res.memberId,
          assigneeTeamId: res.teamId,
          certain: res.certain,
        };
      }),
    };
    const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
    return reply(next.text, next.card, engine, member.language, quotaExceeded);
  }

  if (intent.kind === "assign_work" || intent.kind === "update_progress" || intent.kind === "deliver") {
    const ref: OrderRef =
      intent.kind === "update_progress" ? intent.updates[0]?.target ?? {} : intent.target;
    let matches = await findMatchingOrders(store, member.workshop_id, ref);

    // Follow-up resolution: if no explicit target matched and no customer/product was given, try most recent order from history
    if (matches.length === 0 && !ref.code && !ref.customer && !ref.product) {
      const recentCode = getMostRecentOrderCode(history);
      if (recentCode) {
        matches = await findMatchingOrders(store, member.workshop_id, { code: recentCode });
      }
    }

    if (matches.length === 0 && intent.kind === "update_progress") {
      const myTasks = await store.getMemberTasks(member);
      const stage = intent.updates[0]?.stage?.toLowerCase();
      const filteredTasks = stage ? myTasks.filter((tk) => tk.stage.toLowerCase() === stage) : myTasks;
      const orderIds = Array.from(new Set(filteredTasks.map((tk) => tk.order_id)));
      matches = (await store.listOrders(member.workshop_id)).filter((o) => orderIds.includes(o.id));
    }

    if (matches.length === 1) {
      const next = await prepareOrderAction(store, member, ctx, intent, matches[0], now);
      return reply(next.text, next.card, engine, member.language, quotaExceeded);
    }

    const candidates = (
      matches.length > 1
        ? matches
        : (await store.listOrders(member.workshop_id)).filter(
            (o) => o.status !== "Delivered" && o.status !== "Cancelled",
          )
    ).slice(0, 5);
    const optionsText = candidates.map((o, idx) => `${idx + 1}: ${o.code} ${o.customer_name}'s ${o.product}`).join("; ");
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askWhichOrder(optionsText),
      options: candidates.map((o) => ({
        label: `${o.code} · ${o.customer_name}'s ${o.product}`,
        sublabel: o.due_date ? `Due ${o.due_date}` : o.status,
        utterance: o.code,
      })),
    };
    const choiceDraft: ClarifyOrderChoiceDraft = {
      originalIntent: intent,
      candidates: candidates.map((o) => ({
        orderId: o.id,
        code: o.code,
        customerName: o.customer_name,
        product: o.product,
      })),
    };
    await store.setPendingAction({
      memberId: member.id,
      workshopId: member.workshop_id,
      actionType: "clarify_order_choice",
      payload: choiceDraft,
      summaryText: card.question,
      card,
      now,
    });
    return reply(card.question, card, engine, member.language, quotaExceeded);
  }

  return reply(t.unknownText, null, engine, member.language, quotaExceeded);
}
