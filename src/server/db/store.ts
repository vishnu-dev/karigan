import type { WorkshopContext } from "@/server/nlu/types";
import type {
  ChatMessage,
  Customer,
  Lang,
  MeasurementItem,
  MeasurementUnit,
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

export interface PendingActionRecord {
  member_id: string;
  workshop_id: string;
  action_type: string;
  payload: unknown;
  summary_text: string;
  card: MessageCard | null;
  expires_at: string;
  created_at: string;
}

export interface CreateWorkshopInput {
  name: string;
  city: string;
  trade: Trade;
  defaultLanguage: Lang;
  defaultUnit: MeasurementUnit;
  leaderName: string;
  leaderPhone: string | null;
  leaderAuthUserId: string | null;
}

export interface CreateOrderInput {
  workshopId: string;
  customerName: string;
  customerPhone?: string | null;
  product: string;
  trade: Trade;
  quantity: number;
  materials?: string | null;
  specs?: Record<string, string>;
  measurements?: MeasurementItem[];
  dueDate?: string | null;
  priority?: "normal" | "high";
  createdByMemberId: string;
  tasks?: Array<{
    stage: string;
    assigneeMemberId?: string | null;
    assigneeTeamId?: string | null;
    dueDate?: string | null;
  }>;
  now?: Date;
}

export interface UpdateOrderPatch {
  product?: string;
  quantity?: number;
  materials?: string | null;
  measurements?: MeasurementItem[];
  dueDate?: string | null;
  priority?: "normal" | "high";
  status?: OrderStatus;
  customerPhone?: string | null;
}

export interface PaginatedMessages {
  messages: ChatMessage[];
  hasMore: boolean;
  nextCursor: string | null;
}

export function deriveOrderStatus(
  currentStatus: OrderStatus,
  taskStatuses: TaskStatus[],
): OrderStatus {
  if (currentStatus === "Delivered" || currentStatus === "Cancelled") return currentStatus;
  if (taskStatuses.length === 0) return "New";
  if (taskStatuses.every((s) => s === "Completed")) return "Completed";
  if (taskStatuses.every((s) => s === "Pending")) return "Assigned";
  return "In Progress";
}

export interface KariganStore {
  ping(): Promise<boolean>;

  // Workshops
  getWorkshops(): Promise<Workshop[]>;
  getWorkshop(workshopId: string): Promise<Workshop | null>;
  createWorkshopWithLeader(input: CreateWorkshopInput): Promise<{ workshop: Workshop; leader: Member }>;
  updateWorkshop(workshopId: string, patch: Partial<Pick<Workshop, "name" | "city" | "default_language" | "default_unit" | "timezone">>): Promise<Workshop | null>;

  // Teams
  getWorkshopTeams(workshopId: string): Promise<Team[]>;
  createTeam(workshopId: string, name: string, aliases?: string[]): Promise<Team>;

  // Members
  getMember(memberId: string): Promise<Member | null>;
  getMemberByAuthUserId(authUserId: string): Promise<Member | null>;
  getMemberByPhone(phoneE164: string): Promise<Member | null>;
  linkMemberAuthUser(memberId: string, authUserId: string): Promise<Member | null>;
  getWorkshopMembers(workshopId: string, opts?: { includeInactive?: boolean }): Promise<Member[]>;
  createMember(input: {
    workshopId: string;
    name: string;
    phone: string | null;
    role: Role;
    language: Lang;
    teamId?: string | null;
    aliases?: string[];
  }): Promise<Member>;
  updateMember(
    memberId: string,
    workshopId: string,
    patch: Partial<Pick<Member, "name" | "phone" | "role" | "language" | "team_id" | "aliases" | "is_active">>,
  ): Promise<Member | null>;

  // Customers
  getWorkshopCustomers(workshopId: string): Promise<Customer[]>;
  findOrCreateCustomer(workshopId: string, name: string, phone?: string | null): Promise<Customer>;
  updateCustomer(
    customerId: string,
    workshopId: string,
    patch: Partial<Pick<Customer, "name" | "phone" | "aliases">>,
  ): Promise<Customer | null>;

  // Orders & Tasks
  listOrders(
    workshopId: string,
    opts?: { status?: string; search?: string; limit?: number; offset?: number },
  ): Promise<OrderRecord[]>;
  getOrderById(workshopId: string, orderId: string): Promise<OrderRecord | null>;
  createOrderWithTasks(input: CreateOrderInput): Promise<OrderRecord>;
  updateOrder(
    workshopId: string,
    orderId: string,
    patch: UpdateOrderPatch,
    actorMemberId: string,
    now?: Date,
  ): Promise<OrderRecord | null>;
  deliverOrder(
    workshopId: string,
    orderId: string,
    actorMemberId: string,
    now?: Date,
  ): Promise<OrderRecord | null>;
  getMemberTasks(member: Member): Promise<TaskRecord[]>;
  upsertOrderTask(input: {
    workshopId: string;
    orderId: string;
    stage: string;
    assigneeMemberId: string | null;
    assigneeTeamId: string | null;
    dueDate: string | null;
    actorMemberId: string;
    now?: Date;
  }): Promise<OrderRecord | null>;
  updateTaskStatus(input: {
    workshopId: string;
    orderId: string;
    taskId?: string;
    stage?: string;
    status: TaskStatus;
    actorMemberId: string;
    now?: Date;
  }): Promise<OrderRecord | null>;

  // Messages (cursor-paginated, newest-first in DB -> oldest-first in response)
  listMessages(memberId: string, opts?: { limit?: number; before?: string }): Promise<PaginatedMessages>;
  saveMessage(input: {
    workshopId: string;
    memberId: string;
    role: "user" | "assistant";
    text: string;
    card: MessageCard | null;
    language: Lang;
    confidence: number | null;
    sttEngine: string | null;
    now?: Date;
  }): Promise<ChatMessage>;

  // Pending Actions
  getPendingAction(memberId: string, now?: Date): Promise<PendingActionRecord | null>;
  setPendingAction(input: {
    memberId: string;
    workshopId: string;
    actionType: string;
    payload: unknown;
    summaryText: string;
    card: MessageCard | null;
    now?: Date;
  }): Promise<void>;
  clearPendingAction(memberId: string): Promise<void>;

  // Audit Events
  recordEvent(input: {
    workshopId: string;
    orderId?: string | null;
    memberId?: string | null;
    eventType: string;
    payload?: Record<string, unknown>;
    now?: Date;
  }): Promise<void>;

  // Usage Quotas
  getDailyUsage(workshopId: string, dateIso: string): Promise<UsageQuotaInfo>;
  incrementDailyUsage(
    workshopId: string,
    dateIso: string,
    kind: "stt" | "tts" | "nlu",
  ): Promise<UsageQuotaInfo>;

  // Composite Context & Summaries
  buildWorkshopContext(workshopId: string, lang: Lang): Promise<WorkshopContext>;
  getWorkshopKeyterms(workshopId: string): Promise<string[]>;
  getWorkshopSummary(workshopId: string, period: "today" | "week", now?: Date): Promise<SummaryCardData>;

  // Data Reset (clears orders, tasks, customers, messages, pending actions, and events for one workshop)
  resetWorkshopData(workshopId: string, actorMemberId: string, now?: Date): Promise<void>;
}
