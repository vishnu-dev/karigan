import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";

const PatchOrderSchema = z.object({
  product: z.string().min(1).max(120).optional(),
  quantity: z.number().int().min(1).max(1000).optional(),
  materials: z.string().max(120).nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: z.enum(["normal", "high"]).optional(),
  status: z.enum(["New", "Assigned", "In Progress", "Completed", "Delivered", "Cancelled"]).optional(),
  customerPhone: z.string().max(25).nullable().optional(),
  taskUpdate: z
    .object({
      taskId: z.string().min(1),
      status: z.enum(["Pending", "In Progress", "Completed"]),
    })
    .optional(),
  assignTask: z
    .object({
      stage: z.string().min(1).max(60),
      assigneeMemberId: z.string().nullable().optional(),
      assigneeTeamId: z.string().nullable().optional(),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { id: orderId } = await context.params;
  if (!orderId) {
    return NextResponse.json({ error: "Order ID is required" }, { status: 400 });
  }

  try {
    const body = PatchOrderSchema.parse(await req.json());

    // Workers may only update status of tasks assigned to them or their team
    if (body.taskUpdate) {
      const existing = await session.store.getOrderById(session.workshop.id, orderId);
      if (!existing) {
        return NextResponse.json({ error: "Order not found" }, { status: 404 });
      }
      const task = existing.tasks.find((t) => t.id === body.taskUpdate!.taskId);
      if (!task) {
        return NextResponse.json({ error: "Task not found" }, { status: 404 });
      }
      const isMine =
        task.assignee_member_id === session.member.id ||
        (session.member.team_id !== null && task.assignee_team_id === session.member.team_id);
      if (!isLeader(session) && !isMine) {
        return NextResponse.json({ error: "You can only update your own assigned tasks." }, { status: 403 });
      }
      const updated = await session.store.updateTaskStatus({
        workshopId: session.workshop.id,
        orderId,
        taskId: body.taskUpdate.taskId,
        status: body.taskUpdate.status,
        actorMemberId: session.member.id,
      });
      return NextResponse.json({ order: updated });
    }

    // All other order mutations require leader role
    if (!isLeader(session)) {
      return NextResponse.json({ error: "Only the workshop leader can edit orders." }, { status: 403 });
    }

    if (body.assignTask) {
      const updated = await session.store.upsertOrderTask({
        workshopId: session.workshop.id,
        orderId,
        stage: body.assignTask.stage,
        assigneeMemberId: body.assignTask.assigneeMemberId ?? null,
        assigneeTeamId: body.assignTask.assigneeTeamId ?? null,
        dueDate: body.assignTask.dueDate ?? null,
        actorMemberId: session.member.id,
      });
      if (!updated) return NextResponse.json({ error: "Order not found" }, { status: 404 });
      return NextResponse.json({ order: updated });
    }

    if (body.status === "Delivered") {
      const delivered = await session.store.deliverOrder(session.workshop.id, orderId, session.member.id);
      if (!delivered) return NextResponse.json({ error: "Order not found" }, { status: 404 });
      return NextResponse.json({ order: delivered });
    }

    const updated = await session.store.updateOrder(
      session.workshop.id,
      orderId,
      {
        product: body.product,
        quantity: body.quantity,
        materials: body.materials,
        dueDate: body.dueDate,
        priority: body.priority,
        status: body.status,
        customerPhone: body.customerPhone,
      },
      session.member.id,
    );
    if (!updated) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    return NextResponse.json({ order: updated });
  } catch {
    return NextResponse.json({ error: "Invalid order update" }, { status: 400 });
  }
}
