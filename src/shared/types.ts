export type Lang = "en" | "hi" | "ta" | "kn" | "te" | "ml";
export type Trade = "tailoring" | "carpentry" | "masonry" | "painting" | "decoration";
export type Role = "leader" | "worker";
export type OrderStatus = "New" | "Assigned" | "In Progress" | "Completed" | "Delivered" | "Cancelled";
export type TaskStatus = "Pending" | "In Progress" | "Completed";
export type MeasurementUnit = "in" | "cm" | "ft" | "m" | "mm";

export interface MeasurementItem {
  name: string;
  value: number;
  unit?: MeasurementUnit;
  raw?: string;
}

export interface Workshop {
  id: string;
  name: string;
  city: string;
  trade: Trade;
  code_prefix: string;
  default_language: Lang;
  default_unit: MeasurementUnit;
  timezone: string;
}

export interface Team {
  id: string;
  workshop_id: string;
  name: string;
  aliases: string[];
}

export interface Member {
  id: string;
  workshop_id: string;
  team_id: string | null;
  auth_user_id?: string | null;
  phone: string | null;
  name: string;
  aliases: string[];
  role: Role;
  language: Lang;
  is_active: boolean;
}

export interface Customer {
  id: string;
  workshop_id: string;
  name: string;
  aliases: string[];
  phone: string | null;
}

export interface TaskRecord {
  id: string;
  order_id: string;
  stage: string;
  assignee_member_id: string | null;
  assignee_team_id: string | null;
  assignee_name?: string;
  due_date: string | null;
  status: TaskStatus;
  notes: string | null;
  order_code?: string;
  order_product?: string;
  customer_name?: string;
  order_measurements?: MeasurementItem[];
  order_due_date?: string | null;
}

export interface OrderRecord {
  id: string;
  workshop_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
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
  created_at: string;
  updated_at: string;
  tasks: TaskRecord[];
}

export interface JobCardData {
  type: "job_card";
  mode: "draft" | "saved";
  actionType?: "create_order" | "assign_work" | "update_progress" | "deliver";
  orderId?: string;
  orderCode?: string;
  customerName: string;
  customerPhone?: string | null;
  product: string;
  trade?: Trade;
  quantity: number;
  materials?: string | null;
  specs?: Record<string, string>;
  measurements: MeasurementItem[];
  dueDate?: string | null;
  status: OrderStatus;
  assignments: Array<{
    stage: string;
    assigneeName: string;
    status?: TaskStatus;
    dueDate?: string | null;
  }>;
  pendingActionId?: string;
}

export interface TaskListCardData {
  type: "task_list";
  title: string;
  tasks: Array<{
    id: string;
    orderCode: string;
    customerName: string;
    product: string;
    stage: string;
    assigneeName: string;
    dueDate: string | null;
    status: TaskStatus;
    measurements: MeasurementItem[];
  }>;
}

export interface SummaryCardData {
  type: "summary";
  period: "today" | "week";
  activeOrders: number;
  completedOrders: number;
  pendingTasks: number;
  overdueOrders: number;
  upcomingDeliveries: number;
  workerBreakdown: Array<{
    name: string;
    pending: number;
    inProgress: number;
    completed: number;
  }>;
}

export interface ClarifyCardData {
  type: "clarify";
  question: string;
  options: Array<{
    label: string;
    utterance: string;
    sublabel?: string;
  }>;
}

export type MessageCard =
  | JobCardData
  | TaskListCardData
  | SummaryCardData
  | ClarifyCardData;

export interface ChatMessage {
  id: string;
  workshop_id: string;
  member_id: string;
  role: "user" | "assistant";
  text: string;
  card: MessageCard | null;
  language: Lang;
  confidence: number | null;
  stt_engine: string | null;
  created_at: string;
}

export interface UsageQuotaInfo {
  date: string;
  sttCalls: number;
  ttsCalls: number;
  nluCalls: number;
  dailyAiLimit: number;
  remaining: number;
}

export const LANG_LABELS: Record<Lang, { name: string; native: string; bcp47: string }> = {
  en: { name: "English", native: "English", bcp47: "en-IN" },
  hi: { name: "Hindi", native: "हिन्दी", bcp47: "hi-IN" },
  ta: { name: "Tamil", native: "தமிழ்", bcp47: "ta-IN" },
  kn: { name: "Kannada", native: "ಕನ್ನಡ", bcp47: "kn-IN" },
  te: { name: "Telugu", native: "తెలుగు", bcp47: "te-IN" },
  ml: { name: "Malayalam", native: "മലയാളം", bcp47: "ml-IN" },
};
