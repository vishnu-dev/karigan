import type { KariganStore, PendingActionRecord } from "@/server/db/store";
import { addDaysIso, DEFAULT_TIMEZONE, formatReadableDate, getTodayIso, resolveDateExpr } from "@/server/nlu/dates";
import { parseUtterance } from "@/server/nlu/geminiParser";
import { matchEntity } from "@/server/nlu/phonetics";
import { extractMeasurements } from "@/server/nlu/ruleParser";
import type { Intent, Measurement, OrderRef, WorkshopContext } from "@/server/nlu/types";
import {
  LANG_LABELS,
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
import { getTemplates } from "./i18n/responses";

export interface UtteranceMeta {
  confidence?: number;
  engine?: string;
  snr?: number;
  now?: Date;
  skipQuotaCheck?: boolean;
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
  const { intent, engine } = await parseUtterance(text, ctx, {
    now,
    pendingSummary: pending?.summary_text ?? null,
    skipGemini: quotaExceeded,
    timeZone,
  });

  if (engine === "gemini" && !meta.skipQuotaCheck) {
    await store.incrementDailyUsage(member.workshop_id, todayIso, "nlu");
  }

  // 2. Handle out-of-scope messages before pending clarification can consume them as field values
  if (intent.kind === "out_of_scope") {
    return reply(t.outOfScopeText, null, engine, member.language, quotaExceeded);
  }

  // 3. Handle pending action (confirm / deny / correction / clarification answer)
  if (pending) {
    if (intent.kind === "deny") {
      await store.clearPendingAction(member.id);
      return reply(t.cancelled, null, engine, member.language, quotaExceeded);
    }

    if (pending.action_type === "clarify_create_order") {
      const draft = pending.payload as CreateOrderDraft;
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
        draft.customer = text.trim();
        const next = await validateAndPromptCreateOrder(store, member, ctx, draft, now);
        return reply(next.text, next.card, engine, member.language, quotaExceeded);
      } else if (draft.awaitingField === "product") {
        draft.product = text.trim();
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

    if (pending.action_type === "clarify_order_choice") {
      const choiceDraft = pending.payload as ClarifyOrderChoiceDraft;
      let picked = choiceDraft.candidates.find(
        (c) =>
          text.toLowerCase().includes(c.code.toLowerCase()) ||
          text.toLowerCase().includes(c.customerName.toLowerCase()),
      );
      if (!picked && /\b(first|1|1st|one)\b/i.test(text)) picked = choiceDraft.candidates[0];
      if (!picked && /\b(second|2|2nd|two)\b/i.test(text)) picked = choiceDraft.candidates[1];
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

    if (intent.kind === "confirm") {
      const exec = await executePendingAction(store, member, pending, now);
      return reply(exec.text, exec.card, engine, member.language, quotaExceeded);
    }

    if (intent.kind === "correction" && pending.action_type === "create_order") {
      const draft = pending.payload as CreateOrderDraft;
      if (intent.patch.customer) draft.customer = intent.patch.customer;
      if (intent.patch.materials) draft.materials = intent.patch.materials;
      if (intent.patch.due) draft.dueDate = intent.patch.due.isoDate;
      if (intent.patch.unit) {
        draft.measurements = draft.measurements.map((m) => ({ ...m, unit: intent.patch.unit }));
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
  }

  // 4. Dispatch fresh intents
  if (intent.kind === "switch_language") {
    await store.updateMember(member.id, member.workshop_id, { language: intent.language });
    const newTemplates = getTemplates(intent.language);
    return reply(newTemplates.languageSwitched(LANG_LABELS[intent.language].name), null, engine, intent.language, quotaExceeded);
  }

  if (intent.kind === "help") {
    return reply(t.helpText, null, engine, member.language, quotaExceeded);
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
