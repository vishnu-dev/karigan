import crypto from "node:crypto";
import { addDaysIso, DEFAULT_TIMEZONE, getTodayIso } from "@/server/nlu/dates";
import type { WorkshopContext } from "@/server/nlu/types";
import { normalizePhoneE164 } from "@/shared/phone";
import type {
  ChatMessage,
  Customer,
  Lang,
  MeasurementItem,
  Member,
  MessageCard,
  OrderRecord,
  OrderStatus,
  Role,
  SummaryCardData,
  TaskRecord,
  TaskStatus,
  Team,
  Trade,
  UsageQuotaInfo,
  Workshop,
} from "@/shared/types";
import {
  deriveOrderStatus,
  type CreateOrderInput,
  type CreateWorkshopInput,
  type KariganStore,
  type PaginatedMessages,
  type PendingActionRecord,
  type UpdateOrderPatch,
} from "./store";

const DAILY_AI_LIMIT = Number(process.env.KARIGAN_DAILY_AI_LIMIT || 150);

interface InternalOrder {
  id: string;
  workshop_id: string;
  customer_id: string;
  code: string;
  trade: Trade;
  product: string;
  specs: Record<string, string>;
  measurements: MeasurementItem[];
  materials: string | null;
  quantity: number;
  due_date: string | null;
  status: OrderStatus;
  priority: "normal" | "high";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface InternalTask {
  id: string;
  order_id: string;
  stage: string;
  assignee_member_id: string | null;
  assignee_team_id: string | null;
  due_date: string | null;
  status: TaskStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface InternalEvent {
  id: string;
  workshop_id: string;
  order_id: string | null;
  member_id: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

function codePrefixForTrade(trade: Trade, name: string): string {
  const letters = name.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase();
  if (letters.length >= 2) return letters;
  const map: Record<Trade, string> = {
    tailoring: "TLR",
    carpentry: "CRP",
    masonry: "MSN",
    painting: "PNT",
    decoration: "DEC",
  };
  return map[trade] ?? "ORD";
}

export class MemoryStore implements KariganStore {
  workshops = new Map<string, Workshop>();
  teams = new Map<string, Team>();
  members = new Map<string, Member>();
  customers = new Map<string, Customer>();
  orders = new Map<string, InternalOrder>();
  tasks = new Map<string, InternalTask>();
  messages: ChatMessage[] = [];
  pendingActions = new Map<string, PendingActionRecord>();
  events: InternalEvent[] = [];
  usageDaily = new Map<string, { stt: number; tts: number; nlu: number }>();

  constructor(seed = false, now: Date = new Date()) {
    if (seed) {
      this.seedDemoWorkshops(now);
    }
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async getWorkshops(): Promise<Workshop[]> {
    return Array.from(this.workshops.values());
  }

  async getWorkshop(workshopId: string): Promise<Workshop | null> {
    return this.workshops.get(workshopId) ?? null;
  }

  async createWorkshopWithLeader(input: CreateWorkshopInput): Promise<{ workshop: Workshop; leader: Member }> {
    const wsId = `ws-${crypto.randomUUID().slice(0, 8)}`;
    const workshop: Workshop = {
      id: wsId,
      name: input.name.trim(),
      city: input.city.trim(),
      trade: input.trade,
      code_prefix: codePrefixForTrade(input.trade, input.name),
      default_language: input.defaultLanguage,
      default_unit: input.defaultUnit,
      timezone: DEFAULT_TIMEZONE,
    };
    this.workshops.set(wsId, workshop);

    const leaderId = `mem-${crypto.randomUUID().slice(0, 8)}`;
    const leader: Member = {
      id: leaderId,
      workshop_id: wsId,
      team_id: null,
      auth_user_id: input.leaderAuthUserId,
      phone: normalizePhoneE164(input.leaderPhone),
      name: input.leaderName.trim(),
      aliases: [],
      role: "leader",
      language: input.defaultLanguage,
      is_active: true,
    };
    this.members.set(leaderId, leader);
    return { workshop, leader };
  }

  async updateWorkshop(
    workshopId: string,
    patch: Partial<Pick<Workshop, "name" | "city" | "default_language" | "default_unit" | "timezone">>,
  ): Promise<Workshop | null> {
    const ws = this.workshops.get(workshopId);
    if (!ws) return null;
    const updated: Workshop = { ...ws, ...patch };
    this.workshops.set(workshopId, updated);
    return updated;
  }

  async getWorkshopTeams(workshopId: string): Promise<Team[]> {
    return Array.from(this.teams.values())
      .filter((t) => t.workshop_id === workshopId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createTeam(workshopId: string, name: string, aliases: string[] = []): Promise<Team> {
    const team: Team = {
      id: `tm-${crypto.randomUUID().slice(0, 8)}`,
      workshop_id: workshopId,
      name: name.trim(),
      aliases,
    };
    this.teams.set(team.id, team);
    return team;
  }

  async getMember(memberId: string): Promise<Member | null> {
    return this.members.get(memberId) ?? null;
  }

  async getMemberByAuthUserId(authUserId: string): Promise<Member | null> {
    for (const m of this.members.values()) {
      if (m.auth_user_id === authUserId && m.is_active) return m;
    }
    return null;
  }

  async getMemberByPhone(phoneE164: string): Promise<Member | null> {
    const norm = normalizePhoneE164(phoneE164);
    if (!norm) return null;
    for (const m of this.members.values()) {
      if (m.phone === norm && m.is_active) return m;
    }
    return null;
  }

  async linkMemberAuthUser(memberId: string, authUserId: string): Promise<Member | null> {
    const m = this.members.get(memberId);
    if (!m) return null;
    const updated = { ...m, auth_user_id: authUserId };
    this.members.set(memberId, updated);
    return updated;
  }

  async getWorkshopMembers(workshopId: string, opts?: { includeInactive?: boolean }): Promise<Member[]> {
    return Array.from(this.members.values())
      .filter((m) => m.workshop_id === workshopId && (opts?.includeInactive || m.is_active))
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "leader" ? -1 : 1));
  }

  async createMember(input: {
    workshopId: string;
    name: string;
    phone: string | null;
    role: Role;
    language: Lang;
    teamId?: string | null;
    aliases?: string[];
  }): Promise<Member> {
    const normPhone = normalizePhoneE164(input.phone);
    if (normPhone) {
      for (const existing of this.members.values()) {
        if (existing.phone === normPhone && existing.is_active) {
          throw new Error("This phone number is already registered with a workshop.");
        }
      }
    }
    const member: Member = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      workshop_id: input.workshopId,
      team_id: input.teamId ?? null,
      auth_user_id: null,
      phone: normPhone,
      name: input.name.trim(),
      aliases: input.aliases ?? [],
      role: input.role,
      language: input.language,
      is_active: true,
    };
    this.members.set(member.id, member);
    return member;
  }

  async updateMember(
    memberId: string,
    workshopId: string,
    patch: Partial<Pick<Member, "name" | "phone" | "role" | "language" | "team_id" | "aliases" | "is_active">>,
  ): Promise<Member | null> {
    const existing = this.members.get(memberId);
    if (!existing || existing.workshop_id !== workshopId) return null;
    const nextPhone = patch.phone !== undefined ? normalizePhoneE164(patch.phone) : existing.phone;
    const updated: Member = {
      ...existing,
      ...patch,
      phone: nextPhone,
    };
    this.members.set(memberId, updated);
    return updated;
  }

  async getWorkshopCustomers(workshopId: string): Promise<Customer[]> {
    return Array.from(this.customers.values())
      .filter((c) => c.workshop_id === workshopId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async findOrCreateCustomer(workshopId: string, name: string, phone?: string | null): Promise<Customer> {
    const trimmed = name.trim();
    const normPhone = normalizePhoneE164(phone);
    for (const c of this.customers.values()) {
      if (c.workshop_id === workshopId && c.name.toLowerCase() === trimmed.toLowerCase()) {
        if (normPhone && !c.phone) {
          const updated = { ...c, phone: normPhone };
          this.customers.set(c.id, updated);
          return updated;
        }
        return c;
      }
    }
    const customer: Customer = {
      id: `cust-${crypto.randomUUID().slice(0, 8)}`,
      workshop_id: workshopId,
      name: trimmed,
      aliases: [],
      phone: normPhone,
    };
    this.customers.set(customer.id, customer);
    return customer;
  }

  async updateCustomer(
    customerId: string,
    workshopId: string,
    patch: Partial<Pick<Customer, "name" | "phone" | "aliases">>,
  ): Promise<Customer | null> {
    const existing = this.customers.get(customerId);
    if (!existing || existing.workshop_id !== workshopId) return null;
    const updated: Customer = {
      ...existing,
      ...patch,
      phone: patch.phone !== undefined ? normalizePhoneE164(patch.phone) : existing.phone,
    };
    this.customers.set(customerId, updated);
    return updated;
  }

  private hydrateOrder(o: InternalOrder): OrderRecord {
    const customer = this.customers.get(o.customer_id);
    const orderTasks: TaskRecord[] = Array.from(this.tasks.values())
      .filter((t) => t.order_id === o.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((t) => {
        const assigneeName =
          (t.assignee_member_id ? this.members.get(t.assignee_member_id)?.name : null) ??
          (t.assignee_team_id ? this.teams.get(t.assignee_team_id)?.name : null) ??
          "Unassigned";
        return {
          id: t.id,
          order_id: t.order_id,
          stage: t.stage,
          assignee_member_id: t.assignee_member_id,
          assignee_team_id: t.assignee_team_id,
          assignee_name: assigneeName,
          due_date: t.due_date,
          status: t.status,
          notes: t.notes,
        };
      });

    return {
      id: o.id,
      workshop_id: o.workshop_id,
      customer_id: o.customer_id,
      customer_name: customer?.name ?? "Customer",
      customer_phone: customer?.phone ?? null,
      code: o.code,
      trade: o.trade,
      product: o.product,
      specs: o.specs,
      measurements: o.measurements,
      materials: o.materials,
      quantity: o.quantity,
      due_date: o.due_date,
      status: o.status,
      priority: o.priority,
      created_at: o.created_at,
      updated_at: o.updated_at,
      tasks: orderTasks,
    };
  }

  private nextOrderCodeSync(workshopId: string): string {
    const ws = this.workshops.get(workshopId);
    const prefix = ws?.code_prefix ?? "ORD";
    let maxNum = 100;
    for (const o of this.orders.values()) {
      if (o.workshop_id !== workshopId) continue;
      const m = o.code.match(/-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    return `${prefix}-${maxNum + 1}`;
  }

  async listOrders(
    workshopId: string,
    opts?: { status?: string; search?: string; limit?: number; offset?: number },
  ): Promise<OrderRecord[]> {
    const searchLower = opts?.search?.trim().toLowerCase() ?? "";
    let list = Array.from(this.orders.values())
      .filter((o) => o.workshop_id === workshopId)
      .map((o) => this.hydrateOrder(o));

    if (opts?.status && opts.status !== "all") {
      list = list.filter((o) => o.status === opts.status);
    }
    if (searchLower) {
      list = list.filter(
        (o) =>
          o.code.toLowerCase().includes(searchLower) ||
          o.customer_name.toLowerCase().includes(searchLower) ||
          o.product.toLowerCase().includes(searchLower) ||
          (o.materials ?? "").toLowerCase().includes(searchLower),
      );
    }

    list.sort((a, b) => {
      const aDone = a.status === "Delivered" || a.status === "Cancelled" ? 1 : 0;
      const bDone = b.status === "Delivered" || b.status === "Cancelled" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    });

    const offset = opts?.offset ?? 0;
    const limit = opts?.limit ?? list.length;
    return list.slice(offset, offset + limit);
  }

  async getOrderById(workshopId: string, orderId: string): Promise<OrderRecord | null> {
    const o = this.orders.get(orderId);
    if (!o || o.workshop_id !== workshopId) return null;
    return this.hydrateOrder(o);
  }

  async createOrderWithTasks(input: CreateOrderInput): Promise<OrderRecord> {
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();
    const customer = await this.findOrCreateCustomer(input.workshopId, input.customerName, input.customerPhone);
    const code = this.nextOrderCodeSync(input.workshopId);
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const tasksInput = input.tasks ?? [];
    const status: OrderStatus = tasksInput.length > 0 ? "Assigned" : "New";

    const order: InternalOrder = {
      id: orderId,
      workshop_id: input.workshopId,
      customer_id: customer.id,
      code,
      trade: input.trade,
      product: input.product,
      specs: input.specs ?? {},
      measurements: input.measurements ?? [],
      materials: input.materials ?? null,
      quantity: input.quantity,
      due_date: input.dueDate ?? null,
      status,
      priority: input.priority ?? "normal",
      created_by: input.createdByMemberId,
      created_at: isoNow,
      updated_at: isoNow,
    };
    this.orders.set(orderId, order);

    for (const tk of tasksInput) {
      const taskId = `tsk-${crypto.randomUUID().slice(0, 8)}`;
      this.tasks.set(taskId, {
        id: taskId,
        order_id: orderId,
        stage: tk.stage,
        assignee_member_id: tk.assigneeMemberId ?? null,
        assignee_team_id: tk.assigneeTeamId ?? null,
        due_date: tk.dueDate ?? input.dueDate ?? null,
        status: "Pending",
        notes: null,
        created_at: isoNow,
        updated_at: isoNow,
      });
    }

    await this.recordEvent({
      workshopId: input.workshopId,
      orderId,
      memberId: input.createdByMemberId,
      eventType: "order.created",
      payload: { code, product: input.product, customer: customer.name },
      now,
    });

    return this.hydrateOrder(order);
  }

  async updateOrder(
    workshopId: string,
    orderId: string,
    patch: UpdateOrderPatch,
    actorMemberId: string,
    now: Date = new Date(),
  ): Promise<OrderRecord | null> {
    const existing = this.orders.get(orderId);
    if (!existing || existing.workshop_id !== workshopId) return null;

    if (patch.customerPhone !== undefined) {
      await this.updateCustomer(existing.customer_id, workshopId, { phone: patch.customerPhone });
    }

    const updated: InternalOrder = {
      ...existing,
      product: patch.product ?? existing.product,
      quantity: patch.quantity ?? existing.quantity,
      materials: patch.materials !== undefined ? patch.materials : existing.materials,
      measurements: patch.measurements ?? existing.measurements,
      due_date: patch.dueDate !== undefined ? patch.dueDate : existing.due_date,
      priority: patch.priority ?? existing.priority,
      status: patch.status ?? existing.status,
      updated_at: now.toISOString(),
    };
    this.orders.set(orderId, updated);

    await this.recordEvent({
      workshopId,
      orderId,
      memberId: actorMemberId,
      eventType: "order.updated",
      payload: { patch },
      now,
    });

    return this.hydrateOrder(updated);
  }

  async deliverOrder(
    workshopId: string,
    orderId: string,
    actorMemberId: string,
    now: Date = new Date(),
  ): Promise<OrderRecord | null> {
    const existing = this.orders.get(orderId);
    if (!existing || existing.workshop_id !== workshopId) return null;
    const isoNow = now.toISOString();
    const updated: InternalOrder = { ...existing, status: "Delivered", updated_at: isoNow };
    this.orders.set(orderId, updated);
    for (const tk of this.tasks.values()) {
      if (tk.order_id === orderId) {
        tk.status = "Completed";
        tk.updated_at = isoNow;
      }
    }
    await this.recordEvent({
      workshopId,
      orderId,
      memberId: actorMemberId,
      eventType: "order.delivered",
      payload: { code: existing.code },
      now,
    });
    return this.hydrateOrder(updated);
  }

  async getMemberTasks(member: Member): Promise<TaskRecord[]> {
    const results: TaskRecord[] = [];
    for (const tk of this.tasks.values()) {
      if (tk.status === "Completed") continue;
      const matchesMember =
        tk.assignee_member_id === member.id ||
        (member.team_id !== null && tk.assignee_team_id === member.team_id);
      if (!matchesMember) continue;
      const order = this.orders.get(tk.order_id);
      if (!order || order.workshop_id !== member.workshop_id) continue;
      if (order.status === "Delivered" || order.status === "Cancelled") continue;
      const customer = this.customers.get(order.customer_id);
      const assigneeName =
        (tk.assignee_member_id ? this.members.get(tk.assignee_member_id)?.name : null) ??
        (tk.assignee_team_id ? this.teams.get(tk.assignee_team_id)?.name : null) ??
        "Unassigned";
      results.push({
        id: tk.id,
        order_id: tk.order_id,
        stage: tk.stage,
        assignee_member_id: tk.assignee_member_id,
        assignee_team_id: tk.assignee_team_id,
        assignee_name: assigneeName,
        due_date: tk.due_date ?? order.due_date,
        status: tk.status,
        notes: tk.notes,
        order_code: order.code,
        order_product: order.product,
        customer_name: customer?.name ?? "Customer",
        order_measurements: order.measurements,
        order_due_date: order.due_date,
      });
    }
    results.sort((a, b) => {
      const aDue = a.due_date ?? "9999-12-31";
      const bDue = b.due_date ?? "9999-12-31";
      if (aDue !== bDue) return aDue.localeCompare(bDue);
      return a.status === "In Progress" ? -1 : b.status === "In Progress" ? 1 : 0;
    });
    return results;
  }

  private recomputeOrderStatusSync(orderId: string, now: Date): OrderStatus {
    const o = this.orders.get(orderId);
    if (!o) return "New";
    const taskStatuses = Array.from(this.tasks.values())
      .filter((t) => t.order_id === orderId)
      .map((t) => t.status);
    const next = deriveOrderStatus(o.status, taskStatuses);
    if (next !== o.status) {
      o.status = next;
      o.updated_at = now.toISOString();
    }
    return next;
  }

  async upsertOrderTask(input: {
    workshopId: string;
    orderId: string;
    stage: string;
    assigneeMemberId: string | null;
    assigneeTeamId: string | null;
    dueDate: string | null;
    actorMemberId: string;
    now?: Date;
  }): Promise<OrderRecord | null> {
    const order = this.orders.get(input.orderId);
    if (!order || order.workshop_id !== input.workshopId) return null;
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();

    const existing = Array.from(this.tasks.values()).find(
      (t) => t.order_id === input.orderId && t.stage.toLowerCase() === input.stage.toLowerCase(),
    );
    if (existing) {
      existing.assignee_member_id = input.assigneeMemberId;
      existing.assignee_team_id = input.assigneeTeamId;
      existing.due_date = input.dueDate;
      existing.updated_at = isoNow;
    } else {
      const id = `tsk-${crypto.randomUUID().slice(0, 8)}`;
      this.tasks.set(id, {
        id,
        order_id: input.orderId,
        stage: input.stage,
        assignee_member_id: input.assigneeMemberId,
        assignee_team_id: input.assigneeTeamId,
        due_date: input.dueDate,
        status: "Pending",
        notes: null,
        created_at: isoNow,
        updated_at: isoNow,
      });
    }

    this.recomputeOrderStatusSync(input.orderId, now);
    await this.recordEvent({
      workshopId: input.workshopId,
      orderId: input.orderId,
      memberId: input.actorMemberId,
      eventType: "task.assigned",
      payload: { stage: input.stage, assigneeMemberId: input.assigneeMemberId, assigneeTeamId: input.assigneeTeamId },
      now,
    });
    return this.hydrateOrder(order);
  }

  async updateTaskStatus(input: {
    workshopId: string;
    orderId: string;
    taskId?: string;
    stage?: string;
    status: TaskStatus;
    actorMemberId: string;
    now?: Date;
  }): Promise<OrderRecord | null> {
    const order = this.orders.get(input.orderId);
    if (!order || order.workshop_id !== input.workshopId) return null;
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();

    const orderTasks = Array.from(this.tasks.values()).filter((t) => t.order_id === input.orderId);
    let target: InternalTask | undefined;
    if (input.taskId) {
      target = orderTasks.find((t) => t.id === input.taskId);
    } else if (input.stage) {
      target = orderTasks.find((t) => t.stage.toLowerCase() === input.stage!.toLowerCase());
    } else {
      target =
        orderTasks.find((t) => t.assignee_member_id === input.actorMemberId && t.status !== "Completed") ??
        orderTasks.find((t) => t.status !== "Completed") ??
        orderTasks[0];
    }

    if (target) {
      target.status = input.status;
      target.updated_at = isoNow;
    } else if (input.stage) {
      const id = `tsk-${crypto.randomUUID().slice(0, 8)}`;
      this.tasks.set(id, {
        id,
        order_id: input.orderId,
        stage: input.stage,
        assignee_member_id: input.actorMemberId,
        assignee_team_id: null,
        due_date: order.due_date,
        status: input.status,
        notes: null,
        created_at: isoNow,
        updated_at: isoNow,
      });
    }

    this.recomputeOrderStatusSync(input.orderId, now);
    await this.recordEvent({
      workshopId: input.workshopId,
      orderId: input.orderId,
      memberId: input.actorMemberId,
      eventType: "task.status_updated",
      payload: { taskId: target?.id, stage: target?.stage ?? input.stage, status: input.status },
      now,
    });
    return this.hydrateOrder(order);
  }

  async listMessages(memberId: string, opts?: { limit?: number; before?: string }): Promise<PaginatedMessages> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const all = this.messages.filter((m) => m.member_id === memberId);
    const beforeIdx = opts?.before ? all.findIndex((m) => m.id === opts.before) : -1;
    const sliceEnd = beforeIdx >= 0 ? beforeIdx : all.length;
    const sliceStart = Math.max(0, sliceEnd - limit);
    const messages = all.slice(sliceStart, sliceEnd);
    const hasMore = sliceStart > 0;
    const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;
    return { messages, hasMore, nextCursor };
  }

  async saveMessage(input: {
    workshopId: string;
    memberId: string;
    role: "user" | "assistant";
    text: string;
    card: MessageCard | null;
    language: Lang;
    confidence: number | null;
    sttEngine: string | null;
    now?: Date;
  }): Promise<ChatMessage> {
    const msg: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 12)}`,
      workshop_id: input.workshopId,
      member_id: input.memberId,
      role: input.role,
      text: input.text,
      card: input.card,
      language: input.language,
      confidence: input.confidence,
      stt_engine: input.sttEngine,
      created_at: (input.now ?? new Date()).toISOString(),
    };
    this.messages.push(msg);
    return msg;
  }

  async getPendingAction(memberId: string, now: Date = new Date()): Promise<PendingActionRecord | null> {
    const row = this.pendingActions.get(memberId);
    if (!row) return null;
    if (row.expires_at < now.toISOString()) {
      this.pendingActions.delete(memberId);
      return null;
    }
    return row;
  }

  async setPendingAction(input: {
    memberId: string;
    workshopId: string;
    actionType: string;
    payload: unknown;
    summaryText: string;
    card: MessageCard | null;
    now?: Date;
  }): Promise<void> {
    const now = input.now ?? new Date();
    this.pendingActions.set(input.memberId, {
      member_id: input.memberId,
      workshop_id: input.workshopId,
      action_type: input.actionType,
      payload: input.payload,
      summary_text: input.summaryText,
      card: input.card,
      expires_at: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
      created_at: now.toISOString(),
    });
  }

  async clearPendingAction(memberId: string): Promise<void> {
    this.pendingActions.delete(memberId);
  }

  async recordEvent(input: {
    workshopId: string;
    orderId?: string | null;
    memberId?: string | null;
    eventType: string;
    payload?: Record<string, unknown>;
    now?: Date;
  }): Promise<void> {
    this.events.push({
      id: `evt-${crypto.randomUUID().slice(0, 12)}`,
      workshop_id: input.workshopId,
      order_id: input.orderId ?? null,
      member_id: input.memberId ?? null,
      event_type: input.eventType,
      payload: input.payload ?? {},
      created_at: (input.now ?? new Date()).toISOString(),
    });
  }

  async getDailyUsage(workshopId: string, dateIso: string): Promise<UsageQuotaInfo> {
    const key = `${workshopId}:${dateIso}`;
    const row = this.usageDaily.get(key) ?? { stt: 0, tts: 0, nlu: 0 };
    const total = row.stt + row.nlu;
    return {
      date: dateIso,
      sttCalls: row.stt,
      ttsCalls: row.tts,
      nluCalls: row.nlu,
      dailyAiLimit: DAILY_AI_LIMIT,
      remaining: Math.max(0, DAILY_AI_LIMIT - total),
    };
  }

  async incrementDailyUsage(
    workshopId: string,
    dateIso: string,
    kind: "stt" | "tts" | "nlu",
  ): Promise<UsageQuotaInfo> {
    const key = `${workshopId}:${dateIso}`;
    const row = this.usageDaily.get(key) ?? { stt: 0, tts: 0, nlu: 0 };
    row[kind] += 1;
    this.usageDaily.set(key, row);
    return this.getDailyUsage(workshopId, dateIso);
  }

  async buildWorkshopContext(workshopId: string, lang: Lang): Promise<WorkshopContext> {
    const ws = await this.getWorkshop(workshopId);
    if (!ws) throw new Error(`Workshop not found: ${workshopId}`);
    const members = await this.getWorkshopMembers(workshopId);
    const teams = await this.getWorkshopTeams(workshopId);
    const customers = await this.getWorkshopCustomers(workshopId);
    const openOrders = (await this.listOrders(workshopId))
      .filter((o) => o.status !== "Delivered" && o.status !== "Cancelled")
      .slice(0, 20)
      .map((o) => ({
        code: o.code,
        customer: o.customer_name,
        product: o.product,
        status: o.status,
        dueDate: o.due_date,
        materials: o.materials,
        quantity: o.quantity,
        measurements: o.measurements.map((m) => ({ name: m.name, value: m.value, unit: m.unit })),
        tasks: o.tasks.map((tk) => ({
          stage: tk.stage,
          assignee: tk.assignee_name ?? null,
          status: tk.status,
          dueDate: tk.due_date,
        })),
      }));

    return {
      workshopId,
      trade: ws.trade,
      defaultUnit: ws.default_unit,
      language: lang,
      members: members.map((m) => ({ id: m.id, name: m.name, aliases: m.aliases, role: m.role })),
      teams: teams.map((t) => ({ id: t.id, name: t.name, aliases: t.aliases })),
      customers: customers.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases, phone: c.phone })),
      openOrders,
    };
  }

  async getWorkshopKeyterms(workshopId: string): Promise<string[]> {
    const terms = new Set<string>();
    const members = await this.getWorkshopMembers(workshopId);
    const teams = await this.getWorkshopTeams(workshopId);
    const customers = await this.getWorkshopCustomers(workshopId);
    for (const m of members) terms.add(m.name);
    for (const t of teams) terms.add(t.name);
    for (const c of customers) terms.add(c.name);
    for (const w of [
      "Karigan", "kurta", "blouse", "chest", "length", "cutting", "stitching",
      "dining table", "teak wood", "polishing", "wardrobe", "compound wall",
      "brickwork", "plastering", "tiling", "painting", "primer", "texture",
      "wedding stage", "floral", "lighting", "delivery", "pending", "complete",
    ]) {
      terms.add(w);
    }
    return Array.from(terms).slice(0, 50);
  }

  async getWorkshopSummary(
    workshopId: string,
    period: "today" | "week",
    now: Date = new Date(),
  ): Promise<SummaryCardData> {
    const ws = await this.getWorkshop(workshopId);
    const tz = ws?.timezone ?? DEFAULT_TIMEZONE;
    const todayIso = getTodayIso(now, tz);
    const horizonIso = addDaysIso(now, period === "week" ? 7 : 0, tz);

    const orders = (await this.listOrders(workshopId)).filter((o) => o.status !== "Cancelled");
    const activeOrders = orders.filter((o) => o.status !== "Delivered" && o.status !== "Completed").length;
    const completedOrders = orders.filter((o) => o.status === "Completed" || o.status === "Delivered").length;
    const overdueOrders = orders.filter(
      (o) => o.status !== "Delivered" && o.status !== "Completed" && o.due_date && o.due_date < todayIso,
    ).length;
    const upcomingDeliveries = orders.filter(
      (o) => o.status !== "Delivered" && o.due_date && o.due_date >= todayIso && o.due_date <= horizonIso,
    ).length;

    const allTasks = orders.flatMap((o) => o.tasks);
    const pendingTasks = allTasks.filter((t) => t.status !== "Completed").length;

    const members = await this.getWorkshopMembers(workshopId);
    const workerBreakdown = members
      .filter((m) => m.role === "worker")
      .map((m) => {
        const mine = allTasks.filter(
          (t) => t.assignee_member_id === m.id || (m.team_id !== null && t.assignee_team_id === m.team_id),
        );
        return {
          name: m.name,
          pending: mine.filter((t) => t.status === "Pending").length,
          inProgress: mine.filter((t) => t.status === "In Progress").length,
          completed: mine.filter((t) => t.status === "Completed").length,
        };
      });

    return {
      type: "summary",
      period,
      activeOrders,
      completedOrders,
      pendingTasks,
      overdueOrders,
      upcomingDeliveries,
      workerBreakdown,
    };
  }

  seedDemoWorkshops(now: Date = new Date()): void {
    const isoNow = now.toISOString();
    const d = (offset: number) => addDaysIso(now, offset, DEFAULT_TIMEZONE);

    const addWs = (w: Omit<Workshop, "timezone">) => {
      this.workshops.set(w.id, { ...w, timezone: DEFAULT_TIMEZONE });
    };
    const addTeam = (t: Team) => this.teams.set(t.id, t);
    const addMem = (m: Omit<Member, "auth_user_id" | "is_active">) => {
      this.members.set(m.id, { ...m, auth_user_id: null, is_active: true });
    };
    const addCust = (c: Customer) => this.customers.set(c.id, c);
    const addOrd = (o: Omit<InternalOrder, "created_at" | "updated_at" | "created_by">) => {
      this.orders.set(o.id, { ...o, created_by: null, created_at: isoNow, updated_at: isoNow });
    };
    const addTsk = (t: Omit<InternalTask, "created_at" | "updated_at" | "notes">) => {
      this.tasks.set(t.id, { ...t, notes: null, created_at: isoNow, updated_at: isoNow });
    };

    // 1. Tailoring — Sri Murugan Tailors (Chennai, Tamil)
    addWs({ id: "ws-tailoring", name: "Sri Murugan Tailors", city: "Chennai", trade: "tailoring", code_prefix: "TL", default_language: "ta", default_unit: "in" });
    addMem({ id: "mem-murugan", workshop_id: "ws-tailoring", team_id: null, phone: "+919840011101", name: "Murugan", aliases: ["master", "muruga", "முருகன்"], role: "leader", language: "ta" });
    addMem({ id: "mem-ramesh", workshop_id: "ws-tailoring", team_id: null, phone: "+919840011102", name: "Ramesh", aliases: ["rames", "ரமேஷ்"], role: "worker", language: "ta" });
    addMem({ id: "mem-imran", workshop_id: "ws-tailoring", team_id: null, phone: "+919840011103", name: "Imran", aliases: ["imraan", "இம்ரான்"], role: "worker", language: "ta" });
    addMem({ id: "mem-lakshmi", workshop_id: "ws-tailoring", team_id: null, phone: "+919840011104", name: "Lakshmi", aliases: ["laxmi", "லட்சுமி"], role: "worker", language: "ta" });
    addCust({ id: "cust-meera", workshop_id: "ws-tailoring", name: "Meera", aliases: ["mira", "மீரா"], phone: "+919840011223" });
    addCust({ id: "cust-priya", workshop_id: "ws-tailoring", name: "Priya", aliases: [], phone: "+919840044556" });
    addCust({ id: "cust-karthik", workshop_id: "ws-tailoring", name: "Karthik", aliases: ["kartik"], phone: "+919840077889" });
    addCust({ id: "cust-kavitha", workshop_id: "ws-tailoring", name: "Kavitha", aliases: ["kavita", "கவிதா"], phone: "+919840099001" });

    addOrd({ id: "ord-tl-101", workshop_id: "ws-tailoring", customer_id: "cust-meera", code: "TL-101", trade: "tailoring", product: "kurta", specs: { neck: "boat" }, measurements: [{ name: "chest", value: 36, unit: "in" }, { name: "length", value: 40, unit: "in" }], materials: "cotton", quantity: 1, due_date: d(1), status: "In Progress", priority: "high" });
    addTsk({ id: "tsk-tl-101-1", order_id: "ord-tl-101", stage: "cutting", assignee_member_id: "mem-ramesh", assignee_team_id: null, due_date: d(0), status: "In Progress" });
    addTsk({ id: "tsk-tl-101-2", order_id: "ord-tl-101", stage: "stitching", assignee_member_id: "mem-imran", assignee_team_id: null, due_date: d(1), status: "Pending" });

    addOrd({ id: "ord-tl-102", workshop_id: "ws-tailoring", customer_id: "cust-priya", code: "TL-102", trade: "tailoring", product: "silk blouse", specs: {}, measurements: [{ name: "chest", value: 34, unit: "in" }, { name: "length", value: 14, unit: "in" }], materials: "Kanchipuram silk", quantity: 1, due_date: d(-1), status: "Assigned", priority: "high" });
    addTsk({ id: "tsk-tl-102-1", order_id: "ord-tl-102", stage: "cutting", assignee_member_id: "mem-ramesh", assignee_team_id: null, due_date: d(-1), status: "Pending" });

    addOrd({ id: "ord-tl-103", workshop_id: "ws-tailoring", customer_id: "cust-karthik", code: "TL-103", trade: "tailoring", product: "wedding kurta", specs: {}, measurements: [{ name: "chest", value: 40, unit: "in" }, { name: "length", value: 42, unit: "in" }], materials: "raw silk", quantity: 1, due_date: d(3), status: "Completed", priority: "normal" });
    addTsk({ id: "tsk-tl-103-1", order_id: "ord-tl-103", stage: "embroidery", assignee_member_id: "mem-lakshmi", assignee_team_id: null, due_date: d(2), status: "Completed" });

    // 2. Carpentry — Kumar Wood Works (Bengaluru, Kannada)
    addWs({ id: "ws-carpentry", name: "Kumar Wood Works", city: "Bengaluru", trade: "carpentry", code_prefix: "KW", default_language: "kn", default_unit: "ft" });
    addMem({ id: "mem-venkatesh", workshop_id: "ws-carpentry", team_id: null, phone: "+919845011101", name: "Venkatesh", aliases: ["venkat"], role: "leader", language: "kn" });
    addMem({ id: "mem-kumar", workshop_id: "ws-carpentry", team_id: null, phone: "+919845011102", name: "Kumar", aliases: [], role: "worker", language: "kn" });
    addCust({ id: "cust-ravi", workshop_id: "ws-carpentry", name: "Ravi", aliases: [], phone: "+919845055111" });
    addCust({ id: "cust-sharma", workshop_id: "ws-carpentry", name: "Sharma", aliases: [], phone: "+919845055112" });
    addOrd({ id: "ord-kw-101", workshop_id: "ws-carpentry", customer_id: "cust-ravi", code: "KW-101", trade: "carpentry", product: "dining table", specs: {}, measurements: [{ name: "length", value: 6, unit: "ft" }, { name: "width", value: 3, unit: "ft" }], materials: "teak wood", quantity: 1, due_date: d(2), status: "In Progress", priority: "normal" });
    addTsk({ id: "tsk-kw-101-1", order_id: "ord-kw-101", stage: "cutting", assignee_member_id: "mem-kumar", assignee_team_id: null, due_date: d(1), status: "In Progress" });
    addTsk({ id: "tsk-kw-101-2", order_id: "ord-kw-101", stage: "polishing", assignee_member_id: "mem-kumar", assignee_team_id: null, due_date: d(2), status: "Pending" });
    addOrd({ id: "ord-kw-102", workshop_id: "ws-carpentry", customer_id: "cust-sharma", code: "KW-102", trade: "carpentry", product: "wardrobe", specs: {}, measurements: [{ name: "height", value: 7, unit: "ft" }], materials: "plywood", quantity: 1, due_date: d(-2), status: "Assigned", priority: "high" });
    addTsk({ id: "tsk-kw-102-1", order_id: "ord-kw-102", stage: "joinery", assignee_member_id: "mem-kumar", assignee_team_id: null, due_date: d(-2), status: "Pending" });

    // 3. Painting — Rangoli Painters (Jaipur, Hindi)
    addWs({ id: "ws-painting", name: "Rangoli Painters", city: "Jaipur", trade: "painting", code_prefix: "RP", default_language: "hi", default_unit: "ft" });
    addTeam({ id: "tm-meena", workshop_id: "ws-painting", name: "Meena's team", aliases: ["meena team", "meena"] });
    addMem({ id: "mem-sunil", workshop_id: "ws-painting", team_id: null, phone: "+919829011101", name: "Sunil", aliases: [], role: "leader", language: "hi" });
    addMem({ id: "mem-meena", workshop_id: "ws-painting", team_id: "tm-meena", phone: "+919829011102", name: "Meena", aliases: [], role: "worker", language: "hi" });
    addCust({ id: "cust-verma", workshop_id: "ws-painting", name: "Verma Residence", aliases: ["verma"], phone: "+919829055333" });
    addOrd({ id: "ord-rp-101", workshop_id: "ws-painting", customer_id: "cust-verma", code: "RP-101", trade: "painting", product: "first-floor painting", specs: {}, measurements: [{ name: "area", value: 1800, unit: "ft" }], materials: "emulsion + primer", quantity: 1, due_date: d(3), status: "New", priority: "normal" });

    // 4. Masonry — Shakti Constructions (Hyderabad, Telugu)
    addWs({ id: "ws-masonry", name: "Shakti Constructions", city: "Hyderabad", trade: "masonry", code_prefix: "SC", default_language: "te", default_unit: "ft" });
    addTeam({ id: "tm-masons", workshop_id: "ws-masonry", name: "Masons team", aliases: ["masons", "brick team"] });
    addMem({ id: "mem-raju", workshop_id: "ws-masonry", team_id: null, phone: "+919849011101", name: "Raju", aliases: [], role: "leader", language: "te" });
    addMem({ id: "mem-srinu", workshop_id: "ws-masonry", team_id: "tm-masons", phone: "+919849011102", name: "Srinu", aliases: ["srinivas"], role: "worker", language: "te" });
    addCust({ id: "cust-reddy", workshop_id: "ws-masonry", name: "Reddy", aliases: ["reddy residence"], phone: "+919849055222" });
    addOrd({ id: "ord-sc-101", workshop_id: "ws-masonry", customer_id: "cust-reddy", code: "SC-101", trade: "masonry", product: "plastering", specs: {}, measurements: [{ name: "area", value: 500, unit: "ft" }], materials: "cement", quantity: 1, due_date: d(2), status: "Assigned", priority: "normal" });
    addTsk({ id: "tsk-sc-101-1", order_id: "ord-sc-101", stage: "plastering", assignee_member_id: null, assignee_team_id: "tm-masons", due_date: d(2), status: "Pending" });

    // 5. Decoration — Utsav Decorators (Kochi, Malayalam)
    addWs({ id: "ws-decoration", name: "Utsav Decorators", city: "Kochi", trade: "decoration", code_prefix: "UD", default_language: "ml", default_unit: "ft" });
    addMem({ id: "mem-thomas", workshop_id: "ws-decoration", team_id: null, phone: "+919847011101", name: "Thomas", aliases: [], role: "leader", language: "ml" });
    addMem({ id: "mem-anjali", workshop_id: "ws-decoration", team_id: null, phone: "+919847011102", name: "Anjali", aliases: [], role: "worker", language: "ml" });
    addMem({ id: "mem-faisal", workshop_id: "ws-decoration", team_id: null, phone: "+919847011103", name: "Faisal", aliases: [], role: "worker", language: "ml" });
    addCust({ id: "cust-nair", workshop_id: "ws-decoration", name: "Nair", aliases: ["nair wedding"], phone: "+919847055444" });
    addOrd({ id: "ord-ud-101", workshop_id: "ws-decoration", customer_id: "cust-nair", code: "UD-101", trade: "decoration", product: "mandapam floral", specs: {}, measurements: [{ name: "width", value: 24, unit: "ft" }], materials: "fresh jasmine", quantity: 1, due_date: d(2), status: "Assigned", priority: "high" });
    addTsk({ id: "tsk-ud-101-1", order_id: "ord-ud-101", stage: "floral", assignee_member_id: "mem-anjali", assignee_team_id: null, due_date: d(2), status: "Pending" });
  }

  async resetWorkshopData(workshopId: string, actorMemberId: string, now: Date = new Date()): Promise<void> {
    const orderIds = new Set<string>();
    for (const [id, order] of this.orders.entries()) {
      if (order.workshop_id === workshopId) {
        orderIds.add(id);
        this.orders.delete(id);
      }
    }
    for (const [id, task] of this.tasks.entries()) {
      if (orderIds.has(task.order_id)) {
        this.tasks.delete(id);
      }
    }
    for (const [id, customer] of this.customers.entries()) {
      if (customer.workshop_id === workshopId) {
        this.customers.delete(id);
      }
    }
    this.messages = this.messages.filter((m) => m.workshop_id !== workshopId);
    for (const [memberId, pending] of this.pendingActions.entries()) {
      if (pending.workshop_id === workshopId) {
        this.pendingActions.delete(memberId);
      }
    }
    this.events = this.events.filter((e) => e.workshop_id !== workshopId);

    await this.recordEvent({
      workshopId,
      memberId: actorMemberId,
      eventType: "workshop.reset",
      payload: {},
      now,
    });
  }
}
