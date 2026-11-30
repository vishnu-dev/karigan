import crypto from "node:crypto";
import type Database from "better-sqlite3";
import { recomputeOrderStatus } from "@/server/db/schema";
import { formatReadableDate, resolveDateExpr } from "@/server/nlu/dates";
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
import {
  buildWorkshopContext,
  getMember,
  getMemberTasks,
  getWorkshopSummary,
  listOrders,
  nextOrderCode,
} from "./queries";

export interface UtteranceMeta {
  confidence?: number;
  engine?: string;
  speakerMatch?: boolean;
  snr?: number;
  now?: Date;
}

export interface DialogueResult {
  text: string;
  language: Lang;
  card: MessageCard | null;
  nluEngine: "gemini" | "rules" | "gate";
  userMessageId: string;
  assistantMessageId: string;
}

interface PendingRow {
  member_id: string;
  workshop_id: string;
  action_type: string;
  payload: string;
  summary_text: string;
  card: string | null;
  expires_at: string;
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

function saveMessage(
  db: Database.Database,
  workshopId: string,
  memberId: string,
  role: "user" | "assistant",
  text: string,
  card: MessageCard | null,
  lang: Lang,
  confidence: number | null,
  sttEngine: string | null,
  now: Date,
): string {
  const id = `msg-${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO messages (id, workshop_id, member_id, role, text, card, language, confidence, stt_engine, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    workshopId,
    memberId,
    role,
    text,
    card ? JSON.stringify(card) : null,
    lang,
    confidence,
    sttEngine,
    now.toISOString(),
  );
  return id;
}

function setPendingAction(
  db: Database.Database,
  memberId: string,
  workshopId: string,
  actionType: string,
  payload: unknown,
  summaryText: string,
  card: MessageCard | null,
  now: Date,
): void {
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO pending_actions (member_id, workshop_id, action_type, payload, summary_text, card, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       action_type = excluded.action_type,
       payload = excluded.payload,
       summary_text = excluded.summary_text,
       card = excluded.card,
       expires_at = excluded.expires_at,
       created_at = excluded.created_at`,
  ).run(
    memberId,
    workshopId,
    actionType,
    JSON.stringify(payload),
    summaryText,
    card ? JSON.stringify(card) : null,
    expiresAt,
    now.toISOString(),
  );
}

function clearPendingAction(db: Database.Database, memberId: string): void {
  db.prepare("DELETE FROM pending_actions WHERE member_id = ?").run(memberId);
}

function getPendingAction(db: Database.Database, memberId: string, now: Date): PendingRow | null {
  const row = db
    .prepare("SELECT * FROM pending_actions WHERE member_id = ?")
    .get(memberId) as PendingRow | undefined;
  if (!row) return null;
  if (row.expires_at < now.toISOString()) {
    clearPendingAction(db, memberId);
    return null;
  }
  return row;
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

function findMatchingOrders(db: Database.Database, workshopId: string, ref: OrderRef): OrderRecord[] {
  const openOrders = listOrders(db, workshopId).filter((o) => o.status !== "Delivered");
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

function buildCreateOrderReadback(draft: CreateOrderDraft): string {
  const parts: string[] = [];
  const qtyPrefix = draft.quantity > 1 ? `${draft.quantity} ` : "";
  const matPrefix = draft.materials ? `${draft.materials} ` : "";
  parts.push(`${qtyPrefix}${matPrefix}${draft.product ?? "order"} for ${draft.customer ?? "customer"}`);
  if (draft.measurements.length > 0) {
    const mStr = draft.measurements.map((m) => `${m.name} ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(", ");
    parts.push(`measurements: ${mStr}`);
  }
  if (draft.dueDate) {
    parts.push(`due ${formatReadableDate(draft.dueDate)}`);
  }
  if (draft.assignments.length > 0) {
    const aStr = draft.assignments.map((a) => `${a.stage} to ${a.assigneeName ?? a.assigneeRaw}`).join(" and ");
    parts.push(`assigning ${aStr}`);
  }
  return parts.join(", ") + ".";
}

function validateAndPromptCreateOrder(
  db: Database.Database,
  member: Member,
  ctx: WorkshopContext,
  draft: CreateOrderDraft,
  now: Date,
): { text: string; card: MessageCard } {
  const t = getTemplates(member.language);

  // 1. Check bare measurement numbers without units
  const missingUnit = draft.measurements.filter((m) => !m.unit);
  if (missingUnit.length > 0) {
    draft.awaitingField = "unit";
    const valStr = missingUnit.map((m) => `${m.value} ${m.name}`).join(", ");
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askUnit(valStr),
      options: [
        { label: "Inches (in)", utterance: "inches" },
        { label: "Centimetres (cm)", utterance: "cm" },
        { label: "Feet (ft)", utterance: "feet" },
      ],
    };
    setPendingAction(db, member.id, member.workshop_id, "clarify_create_order", draft, card.question, card, now);
    return { text: card.question, card };
  }

  // 2. Check unknown worker names
  const badWorkerIdx = draft.assignments.findIndex((a) => !a.certain || (!a.assigneeMemberId && !a.assigneeTeamId));
  if (badWorkerIdx !== -1) {
    draft.awaitingField = "worker";
    draft.unknownWorkerIndex = badWorkerIdx;
    const bad = draft.assignments[badWorkerIdx];
    const roster = [
      ...ctx.members.filter((m) => m.role === "worker").map((m) => m.name),
      ...ctx.teams.map((tm) => tm.name),
    ];
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askUnknownWorker(bad.assigneeRaw, roster.join(", ")),
      options: roster.map((name) => ({ label: name, utterance: name })),
    };
    setPendingAction(db, member.id, member.workshop_id, "clarify_create_order", draft, card.question, card, now);
    return { text: card.question, card };
  }

  // 3. Required fields: customer, product, dueDate
  if (!draft.customer) {
    draft.awaitingField = "customer";
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askMissingField("customer name"),
      options: ctx.customers.slice(0, 4).map((c) => ({ label: c.name, utterance: c.name })),
    };
    setPendingAction(db, member.id, member.workshop_id, "clarify_create_order", draft, card.question, card, now);
    return { text: card.question, card };
  }

  if (!draft.product) {
    draft.awaitingField = "product";
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askMissingField("item or product"),
      options: [],
    };
    setPendingAction(db, member.id, member.workshop_id, "clarify_create_order", draft, card.question, card, now);
    return { text: card.question, card };
  }

  if (!draft.dueDate) {
    draft.awaitingField = "due";
    const card: ClarifyCardData = {
      type: "clarify",
      question: t.askMissingField("delivery date"),
      options: [
        { label: "Tomorrow", utterance: "tomorrow" },
        { label: "Friday", utterance: "Friday" },
        { label: "Next week", utterance: "in 5 days" },
      ],
    };
    setPendingAction(db, member.id, member.workshop_id, "clarify_create_order", draft, card.question, card, now);
    return { text: card.question, card };
  }

  // All valid -> awaiting confirm
  draft.awaitingField = undefined;
  const summary = buildCreateOrderReadback(draft);
  const jobCard: JobCardData = {
    type: "job_card",
    mode: "draft",
    actionType: "create_order",
    customerName: draft.customer,
    product: draft.product,
    trade: ctx.trade,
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
  const promptText = t.confirmPrompt(summary);
  setPendingAction(db, member.id, member.workshop_id, "create_order", draft, summary, jobCard, now);
  return { text: promptText, card: jobCard };
}

function executePendingAction(
  db: Database.Database,
  member: Member,
  pending: PendingRow,
  now: Date,
): { text: string; card: MessageCard | null } {
  const t = getTemplates(member.language);
  const isoNow = now.toISOString();

  if (pending.action_type === "create_order") {
    const draft = JSON.parse(pending.payload) as CreateOrderDraft;
    let customerId: string;
    const existingCust = db
      .prepare("SELECT id FROM customers WHERE workshop_id = ? AND LOWER(name) = LOWER(?)")
      .get(member.workshop_id, draft.customer ?? "Walk-in") as { id: string } | undefined;

    if (existingCust) {
      customerId = existingCust.id;
    } else {
      customerId = `cust-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        "INSERT INTO customers (id, workshop_id, name, aliases, phone, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
      ).run(customerId, member.workshop_id, draft.customer ?? "Walk-in", JSON.stringify([draft.customer ?? "Walk-in"]), isoNow);
    }

    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const code = nextOrderCode(db, member.workshop_id);
    const ws = db.prepare("SELECT trade FROM workshops WHERE id = ?").get(member.workshop_id) as { trade: string };

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO orders (id, workshop_id, customer_id, code, trade, product, specs, measurements, materials, quantity, due_date, status, priority, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', 'normal', ?, ?, ?)`,
      ).run(
        orderId,
        member.workshop_id,
        customerId,
        code,
        ws.trade,
        draft.product ?? "custom order",
        JSON.stringify(draft.specs ?? {}),
        JSON.stringify(draft.measurements ?? []),
        draft.materials ?? null,
        draft.quantity ?? 1,
        draft.dueDate ?? null,
        member.id,
        isoNow,
        isoNow,
      );

      for (const a of draft.assignments) {
        db.prepare(
          `INSERT INTO tasks (id, order_id, stage, assignee_member_id, assignee_team_id, due_date, status, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Pending', NULL, ?, ?)`,
        ).run(
          `tsk-${crypto.randomUUID().slice(0, 8)}`,
          orderId,
          a.stage,
          a.assigneeMemberId ?? null,
          a.assigneeTeamId ?? null,
          draft.dueDate ?? null,
          isoNow,
          isoNow,
        );
      }

      recomputeOrderStatus(db, orderId);

      db.prepare(
        "INSERT INTO events (id, workshop_id, order_id, member_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, 'order_created', ?, ?)",
      ).run(`evt-${crypto.randomUUID().slice(0, 8)}`, member.workshop_id, orderId, member.id, JSON.stringify({ code }), isoNow);
    });
    tx();
    clearPendingAction(db, member.id);

    const status = recomputeOrderStatus(db, orderId);
    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "create_order",
      orderCode: code,
      customerName: draft.customer ?? "Walk-in",
      product: draft.product ?? "custom order",
      quantity: draft.quantity,
      materials: draft.materials,
      specs: draft.specs,
      measurements: draft.measurements,
      dueDate: draft.dueDate,
      status,
      assignments: draft.assignments.map((a) => ({
        stage: a.stage,
        assigneeName: a.assigneeName ?? a.assigneeRaw,
        status: "Pending",
        dueDate: draft.dueDate,
      })),
    };
    return { text: t.savedOrder(code, draft.customer ?? "Walk-in", draft.product ?? "order"), card: savedCard };
  }

  if (pending.action_type === "assign_work") {
    const draft = JSON.parse(pending.payload) as AssignWorkDraft;
    const existingTask = db
      .prepare("SELECT id FROM tasks WHERE order_id = ? AND LOWER(stage) = LOWER(?)")
      .get(draft.orderId, draft.stage) as { id: string } | undefined;

    if (existingTask) {
      db.prepare(
        "UPDATE tasks SET assignee_member_id = ?, assignee_team_id = ?, due_date = COALESCE(?, due_date), updated_at = ? WHERE id = ?",
      ).run(draft.assigneeMemberId, draft.assigneeTeamId, draft.dueDate, isoNow, existingTask.id);
    } else {
      db.prepare(
        `INSERT INTO tasks (id, order_id, stage, assignee_member_id, assignee_team_id, due_date, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending', NULL, ?, ?)`,
      ).run(
        `tsk-${crypto.randomUUID().slice(0, 8)}`,
        draft.orderId,
        draft.stage,
        draft.assigneeMemberId,
        draft.assigneeTeamId,
        draft.dueDate,
        isoNow,
        isoNow,
      );
    }
    const status = recomputeOrderStatus(db, draft.orderId);
    clearPendingAction(db, member.id);
    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "assign_work",
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      product: draft.product,
      quantity: 1,
      measurements: [],
      dueDate: draft.dueDate,
      status,
      assignments: [{ stage: draft.stage, assigneeName: draft.assigneeName, status: "Pending", dueDate: draft.dueDate }],
    };
    return {
      text: t.savedUpdate(`${draft.orderCode} ${draft.stage} assigned to ${draft.assigneeName}`),
      card: savedCard,
    };
  }

  if (pending.action_type === "update_progress") {
    const draft = JSON.parse(pending.payload) as UpdateProgressDraft;
    const updatedNames: string[] = [];
    for (const u of draft.updates) {
      if (u.stage) {
        const res = db
          .prepare("UPDATE tasks SET status = ?, updated_at = ? WHERE order_id = ? AND LOWER(stage) = LOWER(?)")
          .run(u.status, isoNow, draft.orderId, u.stage);
        if (res.changes > 0) updatedNames.push(`${u.stage} → ${u.status}`);
      } else {
        const res = db
          .prepare(
            "UPDATE tasks SET status = ?, updated_at = ? WHERE order_id = ? AND (assignee_member_id = ? OR status != 'Completed')",
          )
          .run(u.status, isoNow, draft.orderId, member.id);
        if (res.changes > 0) updatedNames.push(`tasks → ${u.status}`);
      }
    }
    const status = recomputeOrderStatus(db, draft.orderId);
    clearPendingAction(db, member.id);
    const order = listOrders(db, member.workshop_id).find((o) => o.id === draft.orderId);
    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "update_progress",
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      product: draft.product,
      quantity: order?.quantity ?? 1,
      measurements: order?.measurements ?? [],
      dueDate: order?.due_date ?? null,
      status,
      assignments: (order?.tasks ?? []).map((tk) => ({
        stage: tk.stage,
        assigneeName: tk.assignee_name ?? "Unassigned",
        status: tk.status,
        dueDate: tk.due_date,
      })),
    };
    return { text: t.savedUpdate(updatedNames.join(", ") || `${draft.orderCode} updated`), card: savedCard };
  }

  if (pending.action_type === "deliver") {
    const draft = JSON.parse(pending.payload) as DeliverDraft;
    db.prepare("UPDATE orders SET status = 'Delivered', updated_at = ? WHERE id = ?").run(isoNow, draft.orderId);
    db.prepare("UPDATE tasks SET status = 'Completed', updated_at = ? WHERE order_id = ?").run(isoNow, draft.orderId);
    clearPendingAction(db, member.id);
    const savedCard: JobCardData = {
      type: "job_card",
      mode: "saved",
      actionType: "deliver",
      orderCode: draft.orderCode,
      customerName: draft.customerName,
      product: draft.product,
      quantity: 1,
      measurements: [],
      status: "Delivered",
      assignments: [],
    };
    return { text: t.savedUpdate(`${draft.orderCode} marked Delivered`), card: savedCard };
  }

  clearPendingAction(db, member.id);
  return { text: t.cancelled, card: null };
}

function prepareOrderAction(
  db: Database.Database,
  member: Member,
  ctx: WorkshopContext,
  intent: Extract<Intent, { kind: "assign_work" | "update_progress" | "deliver" }>,
  order: OrderRecord,
  now: Date,
): { text: string; card: MessageCard } {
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
    const summary = `Assign ${draft.stage} for ${order.code} (${order.customer_name}'s ${order.product}) to ${draft.assigneeName}${draft.dueDate ? `, due ${formatReadableDate(draft.dueDate)}` : ""}.`;
    const card: JobCardData = {
      type: "job_card",
      mode: "draft",
      actionType: "assign_work",
      orderCode: order.code,
      customerName: order.customer_name,
      product: order.product,
      quantity: order.quantity,
      measurements: order.measurements,
      dueDate: draft.dueDate,
      status: order.status,
      assignments: [{ stage: draft.stage, assigneeName: draft.assigneeName, status: "Pending", dueDate: draft.dueDate }],
    };
    setPendingAction(db, member.id, member.workshop_id, "assign_work", draft, summary, card, now);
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
    const summary = `Update ${order.code} (${order.customer_name}'s ${order.product}): ${desc}.`;
    const card: JobCardData = {
      type: "job_card",
      mode: "draft",
      actionType: "update_progress",
      orderCode: order.code,
      customerName: order.customer_name,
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
    setPendingAction(db, member.id, member.workshop_id, "update_progress", draft, summary, card, now);
    return { text: t.confirmPrompt(summary), card };
  }

  // deliver
  const draft: DeliverDraft = {
    orderId: order.id,
    orderCode: order.code,
    customerName: order.customer_name,
    product: order.product,
  };
  const summary = `Mark order ${order.code} (${order.customer_name}'s ${order.product}) as Delivered.`;
  const card: JobCardData = {
    type: "job_card",
    mode: "draft",
    actionType: "deliver",
    orderCode: order.code,
    customerName: order.customer_name,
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
  setPendingAction(db, member.id, member.workshop_id, "deliver", draft, summary, card, now);
  return { text: t.confirmPrompt(summary), card };
}

export async function handleUtterance(
  db: Database.Database,
  memberId: string,
  text: string,
  meta: UtteranceMeta = {},
): Promise<DialogueResult> {
  const now = meta.now ?? new Date();
  const member = getMember(db, memberId);
  if (!member) throw new Error(`Member not found: ${memberId}`);

  const t = getTemplates(member.language);
  const userMessageId = saveMessage(
    db,
    member.workshop_id,
    member.id,
    "user",
    text,
    null,
    member.language,
    meta.confidence ?? null,
    meta.engine ?? "text",
    now,
  );

  const reply = (
    replyText: string,
    card: MessageCard | null,
    nluEngine: "gemini" | "rules" | "gate",
    lang: Lang = member.language,
  ): DialogueResult => {
    const assistantMessageId = saveMessage(
      db,
      member.workshop_id,
      member.id,
      "assistant",
      replyText,
      card,
      lang,
      null,
      null,
      now,
    );
    return { text: replyText, language: lang, card, nluEngine, userMessageId, assistantMessageId };
  };

  // 1. Confidence / SNR / Primary-speaker gate
  if (meta.speakerMatch === false) {
    return reply(t.speakerMismatch(member.name), null, "gate");
  }
  if ((meta.confidence !== undefined && meta.confidence < 0.55) || (meta.snr !== undefined && meta.snr < 3)) {
    return reply(t.lowConfidence, null, "gate");
  }

  const ctx = buildWorkshopContext(db, member.workshop_id, member.language);
  const pending = getPendingAction(db, member.id, now);
  const { intent, engine } = await parseUtterance(text, ctx, {
    now,
    pendingSummary: pending?.summary_text ?? null,
  });

  // 2. Handle pending action (confirm / deny / correction / clarification answer)
  if (pending) {
    if (intent.kind === "deny") {
      clearPendingAction(db, member.id);
      return reply(t.cancelled, null, engine);
    }

    if (pending.action_type === "clarify_create_order") {
      const draft = JSON.parse(pending.payload) as CreateOrderDraft;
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
          const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
          return reply(next.text, next.card, engine);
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
          const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
          return reply(next.text, next.card, engine);
        }
      } else if (draft.awaitingField === "customer") {
        draft.customer = text.trim();
        const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
        return reply(next.text, next.card, engine);
      } else if (draft.awaitingField === "product") {
        draft.product = text.trim();
        const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
        return reply(next.text, next.card, engine);
      } else if (draft.awaitingField === "due") {
        const d = resolveDateExpr(text, now);
        if (d) {
          draft.dueDate = d.isoDate;
          const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
          return reply(next.text, next.card, engine);
        }
      }
    }

    if (pending.action_type === "clarify_order_choice") {
      const choiceDraft = JSON.parse(pending.payload) as ClarifyOrderChoiceDraft;
      let picked = choiceDraft.candidates.find(
        (c) =>
          text.toLowerCase().includes(c.code.toLowerCase()) ||
          text.toLowerCase().includes(c.customerName.toLowerCase()),
      );
      if (!picked && /\b(first|1|1st|one)\b/i.test(text)) picked = choiceDraft.candidates[0];
      if (!picked && /\b(second|2|2nd|two)\b/i.test(text)) picked = choiceDraft.candidates[1];
      if (picked) {
        clearPendingAction(db, member.id);
        const fullOrder = listOrders(db, member.workshop_id).find((o) => o.id === picked!.orderId);
        if (
          fullOrder &&
          (choiceDraft.originalIntent.kind === "assign_work" ||
            choiceDraft.originalIntent.kind === "update_progress" ||
            choiceDraft.originalIntent.kind === "deliver")
        ) {
          const next = prepareOrderAction(db, member, ctx, choiceDraft.originalIntent, fullOrder, now);
          return reply(next.text, next.card, engine);
        }
      }
    }

    if (intent.kind === "confirm") {
      const exec = executePendingAction(db, member, pending, now);
      return reply(exec.text, exec.card, engine);
    }

    if (intent.kind === "correction" && pending.action_type === "create_order") {
      const draft = JSON.parse(pending.payload) as CreateOrderDraft;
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
      const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
      return reply(next.text, next.card, engine);
    }
  }

  // 3. Dispatch fresh intents
  if (intent.kind === "switch_language") {
    db.prepare("UPDATE members SET language = ? WHERE id = ?").run(intent.language, member.id);
    const newTemplates = getTemplates(intent.language);
    return reply(newTemplates.languageSwitched(LANG_LABELS[intent.language].name), null, engine, intent.language);
  }

  if (intent.kind === "help") {
    return reply(t.helpText, null, engine);
  }

  if (intent.kind === "summary") {
    const summaryCard = getWorkshopSummary(db, member.workshop_id, intent.period, now);
    return reply(t.summaryReadout(summaryCard), summaryCard, engine);
  }

  if (intent.kind === "query") {
    if (intent.scope === "my_tasks") {
      const tasks = getMemberTasks(db, member);
      if (tasks.length === 0) return reply(t.noTasks, null, engine);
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
      return reply(t.tasksReadout(tasks.length, firstLine), card, engine);
    }

    const todayIso = now.toISOString().slice(0, 10);
    const allOrders = listOrders(db, member.workshop_id, { search: intent.search });
    let filtered = allOrders;
    if (intent.scope === "overdue") {
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed" && o.due_date && o.due_date < todayIso);
    } else if (intent.scope === "urgent") {
      const twoDays = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2)).toISOString().slice(0, 10);
      filtered = allOrders.filter((o) => o.status !== "Delivered" && (o.priority === "high" || (o.due_date && o.due_date <= twoDays)));
    } else if (intent.scope === "pending") {
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.status !== "Completed");
    } else if (intent.scope === "deliveries") {
      const days = intent.period === "week" ? 7 : intent.period === "tomorrow" ? 1 : 0;
      const maxDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)).toISOString().slice(0, 10);
      filtered = allOrders.filter((o) => o.status !== "Delivered" && o.due_date && o.due_date <= maxDate);
    }

    if (filtered.length === 0) {
      return reply("No matching orders found.", null, engine);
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
    return reply(`Found ${filtered.length} order${filtered.length === 1 ? "" : "s"}: ${summaryText}.`, card, engine);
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
    const next = validateAndPromptCreateOrder(db, member, ctx, draft, now);
    return reply(next.text, next.card, engine);
  }

  if (intent.kind === "assign_work" || intent.kind === "update_progress" || intent.kind === "deliver") {
    const ref: OrderRef =
      intent.kind === "update_progress" ? intent.updates[0]?.target ?? {} : intent.target;
    let matches = findMatchingOrders(db, member.workshop_id, ref);

    // For worker progress updates without an explicit order name, check their active tasks
    if (matches.length === 0 && intent.kind === "update_progress") {
      const myTasks = getMemberTasks(db, member);
      const stage = intent.updates[0]?.stage?.toLowerCase();
      const filteredTasks = stage ? myTasks.filter((tk) => tk.stage.toLowerCase() === stage) : myTasks;
      const orderIds = Array.from(new Set(filteredTasks.map((tk) => tk.order_id)));
      matches = listOrders(db, member.workshop_id).filter((o) => orderIds.includes(o.id));
    }

    if (matches.length === 1) {
      const next = prepareOrderAction(db, member, ctx, intent, matches[0], now);
      return reply(next.text, next.card, engine);
    }

    const candidates = (matches.length > 1 ? matches : listOrders(db, member.workshop_id).filter((o) => o.status !== "Delivered")).slice(0, 5);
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
    setPendingAction(db, member.id, member.workshop_id, "clarify_order_choice", choiceDraft, card.question, card, now);
    return { ...reply(card.question, card, engine) };
  }

  return reply(t.unknownText, null, engine);
}
