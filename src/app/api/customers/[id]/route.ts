import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { normalizePhoneE164 } from "@/shared/phone";

const PatchCustomerSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  phone: z.string().max(25).nullable().optional(),
  aliases: z.array(z.string().max(40)).max(10).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json({ error: "Only the workshop leader can update customers." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const body = PatchCustomerSchema.parse(await req.json());
    let normPhone: string | null | undefined = undefined;
    if (body.phone !== undefined) {
      if (body.phone === null || body.phone === "") {
        normPhone = null;
      } else {
        normPhone = normalizePhoneE164(body.phone);
        if (!normPhone) {
          return NextResponse.json({ error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
        }
      }
    }
    const updated = await session.store.updateCustomer(id, session.workshop.id, {
      ...body,
      ...(normPhone !== undefined ? { phone: normPhone } : {}),
    });
    if (!updated) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    return NextResponse.json({ customer: updated });
  } catch {
    return NextResponse.json({ error: "Invalid customer update" }, { status: 400 });
  }
}
