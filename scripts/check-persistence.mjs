// Verifies that orders and chat messages created during smoke-journey survive a container restart.

const BASE = process.env.KARIGAN_URL || "http://localhost:3000";

const ordersRes = await fetch(`${BASE}/api/orders?workshopId=ws-tailoring&search=Kavitha`);
if (!ordersRes.ok) throw new Error(`GET /api/orders failed: ${ordersRes.status}`);
const { orders } = await ordersRes.json();
if (!orders.some((o) => o.customer_name === "Kavitha")) {
  throw new Error("Expected persisted order for Kavitha after restart");
}

const msgRes = await fetch(`${BASE}/api/messages?memberId=mem-murugan`);
if (!msgRes.ok) throw new Error(`GET /api/messages failed: ${msgRes.status}`);
const { messages } = await msgRes.json();
if (messages.length < 4) {
  throw new Error(`Expected persisted chat history for Murugan, got ${messages.length} messages`);
}

console.log(`PERSISTENCE OK: ${orders.length} Kavitha order(s), ${messages.length} chat messages survived restart.`);
