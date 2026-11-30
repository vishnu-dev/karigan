import type Database from "better-sqlite3";
import type {
  Lang,
  MeasurementItem,
  Member,
  OrderRecord,
  OrderStatus,
  SummaryCardData,
  TaskRecord,
  TaskStatus,
  Team,
  Trade,
  VoiceProfile,
  Workshop,
} from "@/shared/types";
import type { WorkshopContext } from "@/server/nlu/types";

interface RawMemberRow {
  id: string;
  workshop_id: string;
  team_id: string | null;
  name: string;
  aliases: string;
  role: "leader" | "worker";
  language: Lang;
  voice_profile: string | null;
}

interface RawOrderRow {
  id: string;
  workshop_id: string;
  customer_id: string;
  customer_name: string;
  code: string;
  trade: Trade;
  product: string;
  specs: string;
  measurements: string;
  materials: string | null;
  quantity: number;
  due_date: string | null;
  status: OrderStatus;
  priority: "normal" | "high";
  created_at: string;
  updated_at: string;
}

interface RawTaskRow {
  id: string;
  order_id: string;
  stage: string;
  assignee_member_id: string | null;
  assignee_team_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  status: TaskStatus;
  notes: string | null;
  order_code?: string;
  order_product?: string;
  customer_name?: string;
  order_measurements?: string;
  order_due_date?: string | null;
}

export function getWorkshops(db: Database.Database): Workshop[] {
  return db.prepare("SELECT id, name, city, trade, code_prefix, default_language, default_unit FROM workshops ORDER BY rowid").all() as Workshop[];
}

export function getWorkshop(db: Database.Database, workshopId: string): Workshop | null {
  return (db.prepare("SELECT id, name, city, trade, code_prefix, default_language, default_unit FROM workshops WHERE id = ?").get(workshopId) as Workshop | undefined) ?? null;
}

export function getMember(db: Database.Database, memberId: string): Member | null {
  const row = db
    .prepare("SELECT id, workshop_id, team_id, name, aliases, role, language, voice_profile FROM members WHERE id = ?")
    .get(memberId) as RawMemberRow | undefined;
  if (!row) return null;
  return {
    ...row,
    aliases: JSON.parse(row.aliases || "[]") as string[],
    voice_profile: row.voice_profile ? (JSON.parse(row.voice_profile) as VoiceProfile) : null,
  };
}

export function getWorkshopMembers(db: Database.Database, workshopId: string): Member[] {
  const rows = db
    .prepare("SELECT id, workshop_id, team_id, name, aliases, role, language, voice_profile FROM members WHERE workshop_id = ? ORDER BY role ASC, name ASC")
    .all(workshopId) as RawMemberRow[];
  return rows.map((row) => ({
    ...row,
    aliases: JSON.parse(row.aliases || "[]") as string[],
    voice_profile: row.voice_profile ? (JSON.parse(row.voice_profile) as VoiceProfile) : null,
  }));
}

export function getWorkshopTeams(db: Database.Database, workshopId: string): Team[] {
  const rows = db
    .prepare("SELECT id, workshop_id, name, aliases FROM teams WHERE workshop_id = ? ORDER BY name ASC")
    .all(workshopId) as Array<{ id: string; workshop_id: string; name: string; aliases: string }>;
  return rows.map((r) => ({ ...r, aliases: JSON.parse(r.aliases || "[]") as string[] }));
}

export function buildWorkshopContext(db: Database.Database, workshopId: string, lang: Lang): WorkshopContext {
  const ws = getWorkshop(db, workshopId);
  if (!ws) throw new Error(`Workshop not found: ${workshopId}`);
  const members = getWorkshopMembers(db, workshopId);
  const teams = getWorkshopTeams(db, workshopId);
  const customers = (
    db
      .prepare("SELECT id, name, aliases FROM customers WHERE workshop_id = ?")
      .all(workshopId) as Array<{ id: string; name: string; aliases: string }>
  ).map((c) => ({ id: c.id, name: c.name, aliases: JSON.parse(c.aliases || "[]") as string[] }));

  const openOrders = db
    .prepare(
      `SELECT o.code, c.name as customer, o.product, o.status
       FROM orders o JOIN customers c ON o.customer_id = c.id
       WHERE o.workshop_id = ? AND o.status != 'Delivered'
       ORDER BY o.due_date ASC LIMIT 20`,
    )
    .all(workshopId) as Array<{ code: string; customer: string; product: string; status: string }>;

  return {
    workshopId,
    trade: ws.trade,
    defaultUnit: ws.default_unit,
    language: lang,
    members: members.map((m) => ({ id: m.id, name: m.name, aliases: m.aliases, role: m.role })),
    teams: teams.map((t) => ({ id: t.id, name: t.name, aliases: t.aliases })),
    customers,
    openOrders,
  };
}

export function getWorkshopKeyterms(db: Database.Database, workshopId: string): string[] {
  const terms = new Set<string>();
  const members = getWorkshopMembers(db, workshopId);
  const teams = getWorkshopTeams(db, workshopId);
  const customers = db
    .prepare("SELECT name FROM customers WHERE workshop_id = ?")
    .all(workshopId) as Array<{ name: string }>;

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

function hydrateTasks(db: Database.Database, orderIds: string[]): Map<string, TaskRecord[]> {
  const map = new Map<string, TaskRecord[]>();
  if (orderIds.length === 0) return map;
  const placeholders = orderIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT t.id, t.order_id, t.stage, t.assignee_member_id, t.assignee_team_id,
              COALESCE(m.name, tm.name, 'Unassigned') as assignee_name,
              t.due_date, t.status, t.notes
       FROM tasks t
       LEFT JOIN members m ON t.assignee_member_id = m.id
       LEFT JOIN teams tm ON t.assignee_team_id = tm.id
       WHERE t.order_id IN (${placeholders})
       ORDER BY t.created_at ASC`,
    )
    .all(...orderIds) as RawTaskRow[];

  for (const r of rows) {
    const list = map.get(r.order_id) ?? [];
    list.push({
      id: r.id,
      order_id: r.order_id,
      stage: r.stage,
      assignee_member_id: r.assignee_member_id,
      assignee_team_id: r.assignee_team_id,
      assignee_name: r.assignee_name ?? "Unassigned",
      due_date: r.due_date,
      status: r.status,
      notes: r.notes,
    });
    map.set(r.order_id, list);
  }
  return map;
}

export function listOrders(
  db: Database.Database,
  workshopId: string,
  opts?: { status?: string; search?: string },
): OrderRecord[] {
  const params: unknown[] = [workshopId];
  let where = "WHERE o.workshop_id = ?";
  if (opts?.status && opts.status !== "all") {
    where += " AND o.status = ?";
    params.push(opts.status);
  }
  if (opts?.search?.trim()) {
    where += " AND (LOWER(o.code) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(o.product) LIKE ? OR LOWER(COALESCE(o.materials, '')) LIKE ?)";
    const like = `%${opts.search.trim().toLowerCase()}%`;
    params.push(like, like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT o.*, c.name as customer_name
       FROM orders o
       JOIN customers c ON o.customer_id = c.id
       ${where}
       ORDER BY CASE WHEN o.status = 'Delivered' THEN 1 ELSE 0 END, COALESCE(o.due_date, '9999-12-31') ASC`,
    )
    .all(...params) as RawOrderRow[];

  const tasksMap = hydrateTasks(db, rows.map((r) => r.id));

  return rows.map((r) => ({
    id: r.id,
    workshop_id: r.workshop_id,
    customer_id: r.customer_id,
    customer_name: r.customer_name,
    code: r.code,
    trade: r.trade,
    product: r.product,
    specs: JSON.parse(r.specs || "{}") as Record<string, string>,
    measurements: JSON.parse(r.measurements || "[]") as MeasurementItem[],
    materials: r.materials,
    quantity: r.quantity,
    due_date: r.due_date,
    status: r.status,
    priority: r.priority,
    created_at: r.created_at,
    updated_at: r.updated_at,
    tasks: tasksMap.get(r.id) ?? [],
  }));
}

export function getMemberTasks(db: Database.Database, member: Member): TaskRecord[] {
  const rows = db
    .prepare(
      `SELECT t.id, t.order_id, t.stage, t.assignee_member_id, t.assignee_team_id,
              COALESCE(m.name, tm.name, 'Unassigned') as assignee_name,
              t.due_date, t.status, t.notes,
              o.code as order_code, o.product as order_product, o.measurements as order_measurements,
              o.due_date as order_due_date, c.name as customer_name
       FROM tasks t
       JOIN orders o ON t.order_id = o.id
       JOIN customers c ON o.customer_id = c.id
       LEFT JOIN members m ON t.assignee_member_id = m.id
       LEFT JOIN teams tm ON t.assignee_team_id = tm.id
       WHERE o.workshop_id = ?
         AND o.status != 'Delivered'
         AND t.status != 'Completed'
         AND (t.assignee_member_id = ? OR (? IS NOT NULL AND t.assignee_team_id = ?))
       ORDER BY COALESCE(t.due_date, o.due_date, '9999-12-31') ASC`,
    )
    .all(member.workshop_id, member.id, member.team_id, member.team_id) as RawTaskRow[];

  return rows.map((r) => ({
    id: r.id,
    order_id: r.order_id,
    stage: r.stage,
    assignee_member_id: r.assignee_member_id,
    assignee_team_id: r.assignee_team_id,
    assignee_name: r.assignee_name ?? "Unassigned",
    due_date: r.due_date ?? r.order_due_date ?? null,
    status: r.status,
    notes: r.notes,
    order_code: r.order_code,
    order_product: r.order_product,
    customer_name: r.customer_name,
    order_measurements: r.order_measurements ? (JSON.parse(r.order_measurements) as MeasurementItem[]) : [],
    order_due_date: r.order_due_date ?? null,
  }));
}

export function getWorkshopSummary(
  db: Database.Database,
  workshopId: string,
  period: "today" | "week",
  now: Date = new Date(),
): SummaryCardData {
  const todayIso = now.toISOString().slice(0, 10);
  const horizonDays = period === "today" ? 0 : 7;
  const horizonDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + horizonDays))
    .toISOString()
    .slice(0, 10);

  const orders = listOrders(db, workshopId);
  let activeOrders = 0;
  let completedOrders = 0;
  let overdueOrders = 0;
  let upcomingDeliveries = 0;
  let pendingTasks = 0;

  const workerMap = new Map<string, { pending: number; inProgress: number; completed: number }>();

  for (const o of orders) {
    if (o.status === "Completed" || o.status === "Delivered") {
      completedOrders += 1;
    } else {
      activeOrders += 1;
      if (o.due_date && o.due_date < todayIso) {
        overdueOrders += 1;
      }
      if (o.due_date && o.due_date >= todayIso && o.due_date <= horizonDate) {
        upcomingDeliveries += 1;
      }
    }

    for (const t of o.tasks) {
      if (t.status !== "Completed") pendingTasks += 1;
      const name = t.assignee_name || "Unassigned";
      const entry = workerMap.get(name) ?? { pending: 0, inProgress: 0, completed: 0 };
      if (t.status === "Pending") entry.pending += 1;
      else if (t.status === "In Progress") entry.inProgress += 1;
      else entry.completed += 1;
      workerMap.set(name, entry);
    }
  }

  return {
    type: "summary",
    period,
    activeOrders,
    completedOrders,
    pendingTasks,
    overdueOrders,
    upcomingDeliveries,
    workerBreakdown: Array.from(workerMap.entries()).map(([name, counts]) => ({
      name,
      ...counts,
    })),
  };
}

export function nextOrderCode(db: Database.Database, workshopId: string): string {
  const ws = getWorkshop(db, workshopId);
  const prefix = ws?.code_prefix ?? "KG";
  const rows = db
    .prepare("SELECT code FROM orders WHERE workshop_id = ?")
    .all(workshopId) as Array<{ code: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const m = r.code.match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}
