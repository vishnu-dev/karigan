import type Database from "better-sqlite3";
import type { OrderStatus, TaskStatus } from "@/shared/types";

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS workshops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  trade TEXT NOT NULL,
  code_prefix TEXT NOT NULL,
  default_language TEXT NOT NULL DEFAULT 'en',
  default_unit TEXT NOT NULL DEFAULT 'in',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  team_id TEXT REFERENCES teams(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  role TEXT NOT NULL CHECK(role IN ('leader','worker')),
  language TEXT NOT NULL DEFAULT 'en',
  voice_profile TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  phone TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  trade TEXT NOT NULL,
  product TEXT NOT NULL,
  specs TEXT NOT NULL DEFAULT '{}',
  measurements TEXT NOT NULL DEFAULT '[]',
  materials TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  due_date TEXT,
  status TEXT NOT NULL CHECK(status IN ('New','Assigned','In Progress','Completed','Delivered')) DEFAULT 'New',
  priority TEXT NOT NULL CHECK(priority IN ('normal','high')) DEFAULT 'normal',
  created_by TEXT REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  assignee_member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  assignee_team_id TEXT REFERENCES teams(id) ON DELETE SET NULL,
  due_date TEXT,
  status TEXT NOT NULL CHECK(status IN ('Pending','In Progress','Completed')) DEFAULT 'Pending',
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  text TEXT NOT NULL,
  card TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  confidence REAL,
  stt_engine TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pending_actions (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  card TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_workshop ON orders(workshop_id);
CREATE INDEX IF NOT EXISTS idx_tasks_order ON tasks(order_id);
CREATE INDEX IF NOT EXISTS idx_tasks_member ON tasks(assignee_member_id);
CREATE INDEX IF NOT EXISTS idx_tasks_team ON tasks(assignee_team_id);
CREATE INDEX IF NOT EXISTS idx_messages_member ON messages(member_id, created_at);
`;

export function initSchema(db: Database.Database): void {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);
}

export function deriveOrderStatus(
  currentStatus: OrderStatus,
  taskStatuses: TaskStatus[],
): OrderStatus {
  if (currentStatus === "Delivered") return "Delivered";
  if (taskStatuses.length === 0) return "New";
  if (taskStatuses.every((s) => s === "Completed")) return "Completed";
  if (taskStatuses.every((s) => s === "Pending")) return "Assigned";
  return "In Progress";
}

export function recomputeOrderStatus(db: Database.Database, orderId: string): OrderStatus {
  const order = db
    .prepare("SELECT status FROM orders WHERE id = ?")
    .get(orderId) as { status: OrderStatus } | undefined;
  if (!order) return "New";
  const rows = db
    .prepare("SELECT status FROM tasks WHERE order_id = ?")
    .all(orderId) as { status: TaskStatus }[];
  const next = deriveOrderStatus(
    order.status,
    rows.map((r) => r.status),
  );
  if (next !== order.status) {
    db.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?").run(
      next,
      new Date().toISOString(),
      orderId,
    );
  }
  return next;
}
