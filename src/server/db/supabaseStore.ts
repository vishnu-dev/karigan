import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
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

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function asRecord(val: unknown): Record<string, string> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, string>) : {};
}

export class SupabaseStore implements KariganStore {
  constructor(private readonly client: SupabaseClient) {}

  async ping(): Promise<boolean> {
    const { error } = await this.client.from("workshops").select("id").limit(1);
    return !error;
  }

  async getWorkshops(): Promise<Workshop[]> {
    const { data, error } = await this.client
      .from("workshops")
      .select("id, name, city, trade, code_prefix, default_language, default_unit, timezone")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Workshop[];
  }

  async getWorkshop(workshopId: string): Promise<Workshop | null> {
    const { data, error } = await this.client
      .from("workshops")
      .select("id, name, city, trade, code_prefix, default_language, default_unit, timezone")
      .eq("id", workshopId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Workshop | null) ?? null;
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

    const { error: wsErr } = await this.client.from("workshops").insert(workshop);
    if (wsErr) throw new Error(wsErr.message);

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
    const { error: memErr } = await this.client.from("members").insert(leader);
    if (memErr) {
      await this.client.from("workshops").delete().eq("id", wsId);
      throw new Error(memErr.message);
    }
    return { workshop, leader };
  }

  async updateWorkshop(
    workshopId: string,
    patch: Partial<Pick<Workshop, "name" | "city" | "default_language" | "default_unit" | "timezone">>,
  ): Promise<Workshop | null> {
    const { data, error } = await this.client
      .from("workshops")
      .update(patch)
      .eq("id", workshopId)
      .select("id, name, city, trade, code_prefix, default_language, default_unit, timezone")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Workshop | null) ?? null;
  }

  async getWorkshopTeams(workshopId: string): Promise<Team[]> {
    const { data, error } = await this.client
      .from("teams")
      .select("id, workshop_id, name, aliases")
      .eq("workshop_id", workshopId)
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
      id: r.id,
      workshop_id: r.workshop_id,
      name: r.name,
      aliases: asArray<string>(r.aliases),
    }));
  }

  async createTeam(workshopId: string, name: string, aliases: string[] = []): Promise<Team> {
    const team: Team = {
      id: `tm-${crypto.randomUUID().slice(0, 8)}`,
      workshop_id: workshopId,
      name: name.trim(),
      aliases,
    };
    const { error } = await this.client.from("teams").insert(team);
    if (error) throw new Error(error.message);
    return team;
  }

  private mapMember(r: Record<string, unknown>): Member {
    return {
      id: String(r.id),
      workshop_id: String(r.workshop_id),
      team_id: (r.team_id as string | null) ?? null,
      auth_user_id: (r.auth_user_id as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      name: String(r.name),
      aliases: asArray<string>(r.aliases),
      role: r.role as Role,
      language: r.language as Lang,
      is_active: Boolean(r.is_active ?? true),
    };
  }

  async getMember(memberId: string): Promise<Member | null> {
    const { data, error } = await this.client
      .from("members")
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .eq("id", memberId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? this.mapMember(data) : null;
  }

  async getMemberByAuthUserId(authUserId: string): Promise<Member | null> {
    const { data, error } = await this.client
      .from("members")
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .eq("auth_user_id", authUserId)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? this.mapMember(data) : null;
  }

  async getMemberByPhone(phoneE164: string): Promise<Member | null> {
    const norm = normalizePhoneE164(phoneE164);
    if (!norm) return null;
    const withoutPlus = norm.replace(/^\+/, "");
    const { data, error } = await this.client
      .from("members")
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .in("phone", [norm, withoutPlus])
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? this.mapMember(data) : null;
  }

  async linkMemberAuthUser(memberId: string, authUserId: string): Promise<Member | null> {
    const { data, error } = await this.client
      .from("members")
      .update({ auth_user_id: authUserId })
      .eq("id", memberId)
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? this.mapMember(data) : null;
  }

  async getWorkshopMembers(workshopId: string, opts?: { includeInactive?: boolean }): Promise<Member[]> {
    let q = this.client
      .from("members")
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .eq("workshop_id", workshopId);
    if (!opts?.includeInactive) {
      q = q.eq("is_active", true);
    }
    const { data, error } = await q.order("role", { ascending: true }).order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => this.mapMember(r));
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
    const row = {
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
    const { data, error } = await this.client
      .from("members")
      .insert(row)
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .single();
    if (error) {
      if (error.code === "23505") {
        throw new Error("This phone number is already registered with a workshop.");
      }
      throw new Error(error.message);
    }
    return this.mapMember(data);
  }

  async updateMember(
    memberId: string,
    workshopId: string,
    patch: Partial<Pick<Member, "name" | "phone" | "role" | "language" | "team_id" | "aliases" | "is_active">>,
  ): Promise<Member | null> {
    const cleanPatch: Record<string, unknown> = { ...patch };
    if (patch.phone !== undefined) {
      cleanPatch.phone = normalizePhoneE164(patch.phone);
    }
    const { data, error } = await this.client
      .from("members")
      .update(cleanPatch)
      .eq("id", memberId)
      .eq("workshop_id", workshopId)
      .select("id, workshop_id, team_id, auth_user_id, phone, name, aliases, role, language, is_active")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? this.mapMember(data) : null;
  }

  async getWorkshopCustomers(workshopId: string): Promise<Customer[]> {
    const { data, error } = await this.client
      .from("customers")
      .select("id, workshop_id, name, aliases, phone")
      .eq("workshop_id", workshopId)
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((c) => ({
      id: c.id,
      workshop_id: c.workshop_id,
      name: c.name,
      aliases: asArray<string>(c.aliases),
      phone: c.phone ?? null,
    }));
  }

  async findOrCreateCustomer(workshopId: string, name: string, phone?: string | null): Promise<Customer> {
    const trimmed = name.trim();
    const normPhone = normalizePhoneE164(phone);
    const { data: existingList } = await this.client
      .from("customers")
      .select("id, workshop_id, name, aliases, phone")
      .eq("workshop_id", workshopId)
      .ilike("name", trimmed)
      .limit(1);

    if (existingList && existingList.length > 0) {
      const existing = existingList[0];
      if (normPhone && !existing.phone) {
        await this.client.from("customers").update({ phone: normPhone }).eq("id", existing.id);
        existing.phone = normPhone;
      }
      return {
        id: existing.id,
        workshop_id: existing.workshop_id,
        name: existing.name,
        aliases: asArray<string>(existing.aliases),
        phone: existing.phone ?? null,
      };
    }

    const created: Customer = {
      id: `cust-${crypto.randomUUID().slice(0, 8)}`,
      workshop_id: workshopId,
      name: trimmed,
      aliases: [],
      phone: normPhone,
    };
    const { error } = await this.client.from("customers").insert(created);
    if (error) throw new Error(error.message);
    return created;
  }

  async updateCustomer(
    customerId: string,
    workshopId: string,
    patch: Partial<Pick<Customer, "name" | "phone" | "aliases">>,
  ): Promise<Customer | null> {
    const cleanPatch: Record<string, unknown> = { ...patch };
    if (patch.phone !== undefined) {
      cleanPatch.phone = normalizePhoneE164(patch.phone);
    }
    const { data, error } = await this.client
      .from("customers")
      .update(cleanPatch)
      .eq("id", customerId)
      .eq("workshop_id", workshopId)
      .select("id, workshop_id, name, aliases, phone")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: data.id,
      workshop_id: data.workshop_id,
      name: data.name,
      aliases: asArray<string>(data.aliases),
      phone: data.phone ?? null,
    };
  }

  private async hydrateOrders(
    workshopId: string,
    orderRows: Array<Record<string, unknown>>,
  ): Promise<OrderRecord[]> {
    if (orderRows.length === 0) return [];
    const orderIds = orderRows.map((o) => String(o.id));
    const [members, teams, taskRes] = await Promise.all([
      this.getWorkshopMembers(workshopId, { includeInactive: true }),
      this.getWorkshopTeams(workshopId),
      this.client
        .from("tasks")
        .select("id, order_id, stage, assignee_member_id, assignee_team_id, due_date, status, notes, created_at")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true }),
    ]);

    const memberMap = new Map(members.map((m) => [m.id, m.name]));
    const teamMap = new Map(teams.map((t) => [t.id, t.name]));
    const tasksByOrder = new Map<string, TaskRecord[]>();

    for (const t of taskRes.data ?? []) {
      const list = tasksByOrder.get(t.order_id) ?? [];
      list.push({
        id: t.id,
        order_id: t.order_id,
        stage: t.stage,
        assignee_member_id: t.assignee_member_id ?? null,
        assignee_team_id: t.assignee_team_id ?? null,
        assignee_name:
          (t.assignee_member_id ? memberMap.get(t.assignee_member_id) : undefined) ??
          (t.assignee_team_id ? teamMap.get(t.assignee_team_id) : undefined) ??
          "Unassigned",
        due_date: t.due_date ?? null,
        status: t.status as TaskStatus,
        notes: t.notes ?? null,
      });
      tasksByOrder.set(t.order_id, list);
    }

    return orderRows.map((r) => {
      const cust = r.customers as { name?: string; phone?: string | null } | null;
      return {
        id: String(r.id),
        workshop_id: String(r.workshop_id),
        customer_id: String(r.customer_id),
        customer_name: cust?.name ?? "Customer",
        customer_phone: cust?.phone ?? null,
        code: String(r.code),
        trade: r.trade as Trade,
        product: String(r.product),
        specs: asRecord(r.specs),
        measurements: asArray<MeasurementItem>(r.measurements),
        materials: (r.materials as string | null) ?? null,
        quantity: Number(r.quantity ?? 1),
        due_date: (r.due_date as string | null) ?? null,
        status: r.status as OrderStatus,
        priority: (r.priority as "normal" | "high") ?? "normal",
        created_at: String(r.created_at),
        updated_at: String(r.updated_at),
        tasks: tasksByOrder.get(String(r.id)) ?? [],
      };
    });
  }

  async listOrders(
    workshopId: string,
    opts?: { status?: string; search?: string; limit?: number; offset?: number },
  ): Promise<OrderRecord[]> {
    let q = this.client
      .from("orders")
      .select("*, customers(name, phone)")
      .eq("workshop_id", workshopId);
    if (opts?.status && opts.status !== "all") {
      q = q.eq("status", opts.status);
    }
    const { data, error } = await q.order("due_date", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);

    let hydrated = await this.hydrateOrders(workshopId, (data ?? []) as Array<Record<string, unknown>>);
    if (opts?.search?.trim()) {
      const s = opts.search.trim().toLowerCase();
      hydrated = hydrated.filter(
        (o) =>
          o.code.toLowerCase().includes(s) ||
          o.customer_name.toLowerCase().includes(s) ||
          o.product.toLowerCase().includes(s) ||
          (o.materials ?? "").toLowerCase().includes(s),
      );
    }
    hydrated.sort((a, b) => {
      const aDone = a.status === "Delivered" || a.status === "Cancelled" ? 1 : 0;
      const bDone = b.status === "Delivered" || b.status === "Cancelled" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    });

    const offset = opts?.offset ?? 0;
    const limit = opts?.limit ?? hydrated.length;
    return hydrated.slice(offset, offset + limit);
  }

  async getOrderById(workshopId: string, orderId: string): Promise<OrderRecord | null> {
    const { data, error } = await this.client
      .from("orders")
      .select("*, customers(name, phone)")
      .eq("workshop_id", workshopId)
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const list = await this.hydrateOrders(workshopId, [data as Record<string, unknown>]);
    return list[0] ?? null;
  }

  private async nextOrderCode(workshopId: string): Promise<string> {
    const ws = await this.getWorkshop(workshopId);
    const prefix = ws?.code_prefix ?? "ORD";
    const { data } = await this.client.from("orders").select("code").eq("workshop_id", workshopId);
    let maxNum = 100;
    for (const r of data ?? []) {
      const m = String(r.code).match(/-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    return `${prefix}-${maxNum + 1}`;
  }

  async createOrderWithTasks(input: CreateOrderInput): Promise<OrderRecord> {
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();
    const customer = await this.findOrCreateCustomer(input.workshopId, input.customerName, input.customerPhone);
    const code = await this.nextOrderCode(input.workshopId);
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const tasksInput = input.tasks ?? [];
    const status: OrderStatus = tasksInput.length > 0 ? "Assigned" : "New";

    const { error: ordErr } = await this.client.from("orders").insert({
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
    });
    if (ordErr) throw new Error(ordErr.message);

    if (tasksInput.length > 0) {
      const rows = tasksInput.map((tk) => ({
        id: `tsk-${crypto.randomUUID().slice(0, 8)}`,
        order_id: orderId,
        stage: tk.stage,
        assignee_member_id: tk.assigneeMemberId ?? null,
        assignee_team_id: tk.assigneeTeamId ?? null,
        due_date: tk.dueDate ?? input.dueDate ?? null,
        status: "Pending",
        notes: null,
        created_at: isoNow,
        updated_at: isoNow,
      }));
      const { error: tkErr } = await this.client.from("tasks").insert(rows);
      if (tkErr) throw new Error(tkErr.message);
    }

    await this.recordEvent({
      workshopId: input.workshopId,
      orderId,
      memberId: input.createdByMemberId,
      eventType: "order.created",
      payload: { code, product: input.product, customer: customer.name },
      now,
    });

    const created = await this.getOrderById(input.workshopId, orderId);
    if (!created) throw new Error("Failed to load created order");
    return created;
  }

  async updateOrder(
    workshopId: string,
    orderId: string,
    patch: UpdateOrderPatch,
    actorMemberId: string,
    now: Date = new Date(),
  ): Promise<OrderRecord | null> {
    const existing = await this.getOrderById(workshopId, orderId);
    if (!existing) return null;

    if (patch.customerPhone !== undefined) {
      await this.updateCustomer(existing.customer_id, workshopId, { phone: patch.customerPhone });
    }

    const dbPatch: Record<string, unknown> = { updated_at: now.toISOString() };
    if (patch.product !== undefined) dbPatch.product = patch.product;
    if (patch.quantity !== undefined) dbPatch.quantity = patch.quantity;
    if (patch.materials !== undefined) dbPatch.materials = patch.materials;
    if (patch.measurements !== undefined) dbPatch.measurements = patch.measurements;
    if (patch.dueDate !== undefined) dbPatch.due_date = patch.dueDate;
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.status !== undefined) dbPatch.status = patch.status;

    const { error } = await this.client
      .from("orders")
      .update(dbPatch)
      .eq("id", orderId)
      .eq("workshop_id", workshopId);
    if (error) throw new Error(error.message);

    await this.recordEvent({
      workshopId,
      orderId,
      memberId: actorMemberId,
      eventType: "order.updated",
      payload: { patch },
      now,
    });
    return this.getOrderById(workshopId, orderId);
  }

  async deliverOrder(
    workshopId: string,
    orderId: string,
    actorMemberId: string,
    now: Date = new Date(),
  ): Promise<OrderRecord | null> {
    const isoNow = now.toISOString();
    const { error: ordErr } = await this.client
      .from("orders")
      .update({ status: "Delivered", updated_at: isoNow })
      .eq("id", orderId)
      .eq("workshop_id", workshopId);
    if (ordErr) throw new Error(ordErr.message);

    await this.client
      .from("tasks")
      .update({ status: "Completed", updated_at: isoNow })
      .eq("order_id", orderId);

    await this.recordEvent({
      workshopId,
      orderId,
      memberId: actorMemberId,
      eventType: "order.delivered",
      payload: {},
      now,
    });
    return this.getOrderById(workshopId, orderId);
  }

  private async recomputeOrderStatus(workshopId: string, orderId: string, now: Date): Promise<void> {
    const order = await this.getOrderById(workshopId, orderId);
    if (!order) return;
    const next = deriveOrderStatus(
      order.status,
      order.tasks.map((t) => t.status),
    );
    if (next !== order.status) {
      await this.client
        .from("orders")
        .update({ status: next, updated_at: now.toISOString() })
        .eq("id", orderId)
        .eq("workshop_id", workshopId);
    }
  }

  async getMemberTasks(member: Member): Promise<TaskRecord[]> {
    const orders = await this.listOrders(member.workshop_id);
    const active = orders.filter((o) => o.status !== "Delivered" && o.status !== "Cancelled");
    const tasks: TaskRecord[] = [];
    for (const o of active) {
      for (const tk of o.tasks) {
        if (tk.status === "Completed") continue;
        const matches =
          tk.assignee_member_id === member.id ||
          (member.team_id !== null && tk.assignee_team_id === member.team_id);
        if (!matches) continue;
        tasks.push({
          ...tk,
          due_date: tk.due_date ?? o.due_date,
          order_code: o.code,
          order_product: o.product,
          customer_name: o.customer_name,
          order_measurements: o.measurements,
          order_due_date: o.due_date,
        });
      }
    }
    return tasks;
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
    const order = await this.getOrderById(input.workshopId, input.orderId);
    if (!order) return null;
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();

    const existing = order.tasks.find((t) => t.stage.toLowerCase() === input.stage.toLowerCase());
    if (existing) {
      await this.client
        .from("tasks")
        .update({
          assignee_member_id: input.assigneeMemberId,
          assignee_team_id: input.assigneeTeamId,
          due_date: input.dueDate,
          updated_at: isoNow,
        })
        .eq("id", existing.id);
    } else {
      await this.client.from("tasks").insert({
        id: `tsk-${crypto.randomUUID().slice(0, 8)}`,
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

    await this.recomputeOrderStatus(input.workshopId, input.orderId, now);
    await this.recordEvent({
      workshopId: input.workshopId,
      orderId: input.orderId,
      memberId: input.actorMemberId,
      eventType: "task.assigned",
      payload: { stage: input.stage },
      now,
    });
    return this.getOrderById(input.workshopId, input.orderId);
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
    const order = await this.getOrderById(input.workshopId, input.orderId);
    if (!order) return null;
    const now = input.now ?? new Date();
    const isoNow = now.toISOString();

    let target = input.taskId
      ? order.tasks.find((t) => t.id === input.taskId)
      : input.stage
        ? order.tasks.find((t) => t.stage.toLowerCase() === input.stage!.toLowerCase())
        : order.tasks.find((t) => t.assignee_member_id === input.actorMemberId && t.status !== "Completed") ??
          order.tasks.find((t) => t.status !== "Completed") ??
          order.tasks[0];

    if (target) {
      await this.client
        .from("tasks")
        .update({ status: input.status, updated_at: isoNow })
        .eq("id", target.id);
    } else if (input.stage) {
      const id = `tsk-${crypto.randomUUID().slice(0, 8)}`;
      await this.client.from("tasks").insert({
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
      target = { id, order_id: input.orderId, stage: input.stage, assignee_member_id: input.actorMemberId, assignee_team_id: null, due_date: order.due_date, status: input.status, notes: null };
    }

    await this.recomputeOrderStatus(input.workshopId, input.orderId, now);
    await this.recordEvent({
      workshopId: input.workshopId,
      orderId: input.orderId,
      memberId: input.actorMemberId,
      eventType: "task.status_updated",
      payload: { taskId: target?.id, stage: target?.stage ?? input.stage, status: input.status },
      now,
    });
    return this.getOrderById(input.workshopId, input.orderId);
  }

  async listMessages(memberId: string, opts?: { limit?: number; before?: string }): Promise<PaginatedMessages> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    let beforeCreatedAt: string | null = null;
    if (opts?.before) {
      const { data: cursorRow } = await this.client
        .from("messages")
        .select("created_at")
        .eq("id", opts.before)
        .maybeSingle();
      beforeCreatedAt = cursorRow?.created_at ?? null;
    }

    let q = this.client
      .from("messages")
      .select("id, workshop_id, member_id, role, text, card, language, confidence, stt_engine, created_at")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(limit + 1);

    if (beforeCreatedAt) {
      q = q.lt("created_at", beforeCreatedAt);
    }

    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as ChatMessage[];
    const hasMore = rows.length > limit;
    const pageDesc = hasMore ? rows.slice(0, limit) : rows;
    const messages = pageDesc.reverse().sort((a, b) => {
      const cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (cmp !== 0) return cmp;
      if (a.role === b.role) return 0;
      return a.role === "user" ? -1 : 1;
    });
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
    const { error } = await this.client.from("messages").insert(msg);
    if (error) throw new Error(error.message);
    return msg;
  }

  async getPendingAction(memberId: string, now: Date = new Date()): Promise<PendingActionRecord | null> {
    const { data, error } = await this.client
      .from("pending_actions")
      .select("*")
      .eq("member_id", memberId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    if (String(data.expires_at) < now.toISOString()) {
      await this.clearPendingAction(memberId);
      return null;
    }
    return data as PendingActionRecord;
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
    const { error } = await this.client.from("pending_actions").upsert({
      member_id: input.memberId,
      workshop_id: input.workshopId,
      action_type: input.actionType,
      payload: input.payload,
      summary_text: input.summaryText,
      card: input.card,
      expires_at: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
      created_at: now.toISOString(),
    });
    if (error) throw new Error(error.message);
  }

  async clearPendingAction(memberId: string): Promise<void> {
    await this.client.from("pending_actions").delete().eq("member_id", memberId);
  }

  async recordEvent(input: {
    workshopId: string;
    orderId?: string | null;
    memberId?: string | null;
    eventType: string;
    payload?: Record<string, unknown>;
    now?: Date;
  }): Promise<void> {
    await this.client.from("events").insert({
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
    const { data } = await this.client
      .from("usage_daily")
      .select("stt_calls, tts_calls, nlu_calls")
      .eq("workshop_id", workshopId)
      .eq("usage_date", dateIso)
      .maybeSingle();
    const sttCalls = Number(data?.stt_calls ?? 0);
    const ttsCalls = Number(data?.tts_calls ?? 0);
    const nluCalls = Number(data?.nlu_calls ?? 0);
    return {
      date: dateIso,
      sttCalls,
      ttsCalls,
      nluCalls,
      dailyAiLimit: DAILY_AI_LIMIT,
      remaining: Math.max(0, DAILY_AI_LIMIT - (sttCalls + nluCalls)),
    };
  }

  async incrementDailyUsage(
    workshopId: string,
    dateIso: string,
    kind: "stt" | "tts" | "nlu",
  ): Promise<UsageQuotaInfo> {
    const cur = await this.getDailyUsage(workshopId, dateIso);
    const next = {
      workshop_id: workshopId,
      usage_date: dateIso,
      stt_calls: cur.sttCalls + (kind === "stt" ? 1 : 0),
      tts_calls: cur.ttsCalls + (kind === "tts" ? 1 : 0),
      nlu_calls: cur.nluCalls + (kind === "nlu" ? 1 : 0),
    };
    await this.client.from("usage_daily").upsert(next, { onConflict: "workshop_id,usage_date" });
    return this.getDailyUsage(workshopId, dateIso);
  }

  async buildWorkshopContext(workshopId: string, lang: Lang): Promise<WorkshopContext> {
    const ws = await this.getWorkshop(workshopId);
    if (!ws) throw new Error(`Workshop not found: ${workshopId}`);
    const [members, teams, customers, orders] = await Promise.all([
      this.getWorkshopMembers(workshopId),
      this.getWorkshopTeams(workshopId),
      this.getWorkshopCustomers(workshopId),
      this.listOrders(workshopId),
    ]);
    const openOrders = orders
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
    const [members, teams, customers] = await Promise.all([
      this.getWorkshopMembers(workshopId),
      this.getWorkshopTeams(workshopId),
      this.getWorkshopCustomers(workshopId),
    ]);
    const terms = new Set<string>();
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

    const [orders, members] = await Promise.all([
      this.listOrders(workshopId),
      this.getWorkshopMembers(workshopId),
    ]);
    const valid = orders.filter((o) => o.status !== "Cancelled");
    const activeOrders = valid.filter((o) => o.status !== "Delivered" && o.status !== "Completed").length;
    const completedOrders = valid.filter((o) => o.status === "Completed" || o.status === "Delivered").length;
    const overdueOrders = valid.filter(
      (o) => o.status !== "Delivered" && o.status !== "Completed" && o.due_date && o.due_date < todayIso,
    ).length;
    const upcomingDeliveries = valid.filter(
      (o) => o.status !== "Delivered" && o.due_date && o.due_date >= todayIso && o.due_date <= horizonIso,
    ).length;

    const allTasks = valid.flatMap((o) => o.tasks);
    const pendingTasks = allTasks.filter((t) => t.status !== "Completed").length;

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

  async resetWorkshopData(workshopId: string, actorMemberId: string, now: Date = new Date()): Promise<void> {
    // Delete dependent tables first; tasks cascade-deletes with orders.
    const tables = ["pending_actions", "messages", "events", "orders", "customers"] as const;
    for (const table of tables) {
      const { error } = await this.client.from(table).delete().eq("workshop_id", workshopId);
      if (error) throw new Error(`Failed to clear ${table}: ${error.message}`);
    }

    await this.recordEvent({
      workshopId,
      memberId: actorMemberId,
      eventType: "workshop.reset",
      payload: {},
      now,
    });
  }
}
