import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db/db";
import { getWorkshopMembers, getWorkshopTeams, listOrders } from "@/server/agent/queries";

export async function GET(req: NextRequest) {
  const workshopId = req.nextUrl.searchParams.get("workshopId");
  if (!workshopId) {
    return NextResponse.json({ error: "workshopId is required" }, { status: 400 });
  }
  const db = getDb();
  const members = getWorkshopMembers(db, workshopId);
  const teams = getWorkshopTeams(db, workshopId);
  const orders = listOrders(db, workshopId);

  const memberStats = members.map((m) => {
    const tasks = orders.flatMap((o) =>
      o.tasks
        .filter((t) => t.assignee_member_id === m.id || (m.team_id && t.assignee_team_id === m.team_id))
        .map((t) => ({
          ...t,
          order_code: o.code,
          customer_name: o.customer_name,
          order_product: o.product,
        })),
    );
    return {
      ...m,
      counts: {
        pending: tasks.filter((t) => t.status === "Pending").length,
        inProgress: tasks.filter((t) => t.status === "In Progress").length,
        completed: tasks.filter((t) => t.status === "Completed").length,
      },
      tasks,
    };
  });

  return NextResponse.json({ members: memberStats, teams });
}
