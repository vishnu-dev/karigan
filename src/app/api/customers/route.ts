import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { normalizePhoneE164 } from "@/shared/phone";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const customers = await session.store.getWorkshopCustomers(session.workshop.id);
  return NextResponse.json({ customers });
}

const CreateCustomerSchema = z.object({
  name: z.string().min(1).max(80),
  phone: z.string().max(25).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json({ error: "Only the workshop leader can add customers." }, { status: 403 });
  }

  try {
    const body = CreateCustomerSchema.parse(await req.json());
    const phone = body.phone ? normalizePhoneE164(body.phone) : null;
    if (body.phone && !phone) {
      return NextResponse.json({ error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
    }
    const customer = await session.store.findOrCreateCustomer(session.workshop.id, body.name, phone);
    return NextResponse.json({ customer }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save customer" }, { status: 400 });
  }
}
