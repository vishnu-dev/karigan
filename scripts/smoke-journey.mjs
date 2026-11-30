// End-to-end API smoke journey against a running Karigan server (default http://localhost:3000).
// Verifies: create order -> unit clarification -> confirm -> worker query -> progress -> summary.

const BASE = process.env.KARIGAN_URL || "http://localhost:3000";

async function postChat(memberId, text) {
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId, text, confidence: 0.96, engine: "smoke" }),
  });
  if (!res.ok) throw new Error(`POST /api/chat failed (${res.status}): ${await res.text()}`);
  return res.json();
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const health = await (await fetch(`${BASE}/api/health`)).json();
console.log("Health:", health);

// 1. Leader creates kurta order with bare measurements
const r1 = await postChat(
  "mem-murugan",
  "New kurta for Kavitha, 38 chest, 42 length, ready by Thursday. Give cutting to Ramesh and stitching to Imran.",
);
assert(r1.card?.type === "clarify", `Expected clarify card for bare numbers, got ${r1.card?.type}`);
console.log("Step 1 (unit clarify): OK");

// 2. Leader supplies unit -> draft job card
const r2 = await postChat("mem-murugan", "inches");
assert(r2.card?.type === "job_card" && r2.card?.mode === "draft", "Expected draft job_card");
console.log("Step 2 (draft readback): OK");

// 3. Leader confirms in Tamil -> saved order
const r3 = await postChat("mem-murugan", "aamaa");
assert(r3.card?.type === "job_card" && r3.card?.mode === "saved", "Expected saved job_card");
console.log(`Step 3 (order saved ${r3.card.orderCode}): OK`);

// 4. Worker queries tasks in Tamil
const r4 = await postChat("mem-ramesh", "Enakku adutha velai enna?");
assert(r4.card?.type === "task_list" && r4.card.tasks.length >= 1, "Expected worker task_list");
console.log(`Step 4 (worker tasks: ${r4.card.tasks.length}): OK`);

// 5. Worker reports cutting done -> confirm
const r5 = await postChat("mem-ramesh", `${r3.card.orderCode} cutting mudinjidhu`);
assert(r5.card?.type === "job_card" && r5.card?.mode === "draft", "Expected draft progress update");
const r6 = await postChat("mem-ramesh", "aamaa");
assert(r6.card?.type === "job_card" && r6.card?.mode === "saved", "Expected saved progress update");
console.log("Step 5 (progress update confirmed): OK");

// 6. Leader asks for weekly summary
const r7 = await postChat("mem-murugan", "Give me the weekly summary");
assert(r7.card?.type === "summary" && r7.card.activeOrders >= 4, "Expected weekly summary card");
console.log("Step 6 (weekly summary):", {
  activeOrders: r7.card.activeOrders,
  pendingTasks: r7.card.pendingTasks,
  overdueOrders: r7.card.overdueOrders,
});

console.log("ALL SMOKE JOURNEY CHECKS PASSED.");
