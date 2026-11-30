import { describe, expect, it, beforeEach } from "vitest";
import type Database from "better-sqlite3";
import { createDatabase } from "@/server/db/db";
import { handleUtterance } from "@/server/agent/dialogue";

const FIXED_NOW = new Date("2026-11-30T10:00:00Z");

describe("handleUtterance (dialogue manager)", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createDatabase(":memory:", FIXED_NOW);
  });

  it("never writes to DB before spoken confirmation, then saves on 'yes'", async () => {
    const beforeCount = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE workshop_id = 'ws-tailoring'").get() as { c: number }).c;

    const draft = await handleUtterance(
      db,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, 42 inch length, ready by Thursday. Give cutting to Ramesh and stitching to Imran.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(draft.card?.type).toBe("job_card");
    if (draft.card?.type === "job_card") {
      expect(draft.card.mode).toBe("draft");
      expect(draft.card.customerName).toBe("Kavitha");
    }

    const midCount = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE workshop_id = 'ws-tailoring'").get() as { c: number }).c;
    expect(midCount).toBe(beforeCount);

    const saved = await handleUtterance(db, "mem-murugan", "aamaa", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(saved.card?.type).toBe("job_card");
    if (saved.card?.type === "job_card") {
      expect(saved.card.mode).toBe("saved");
      expect(saved.card.orderCode).toMatch(/^TL-\d{4}$/);
    }

    const afterCount = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE workshop_id = 'ws-tailoring'").get() as { c: number }).c;
    expect(afterCount).toBe(beforeCount + 1);
  });

  it("asks for measurement unit when given bare numbers", async () => {
    const res = await handleUtterance(
      db,
      "mem-murugan",
      "New kurta for Meera, 38 chest, 42 length, ready by Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    expect(res.text).toMatch(/inch|centimet|unit|இன்ச்|சென்டிமீட்டர்/i);

    // Answering "inches" resolves the unit and moves to draft confirmation
    const afterUnit = await handleUtterance(db, "mem-murugan", "inches", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });
    expect(afterUnit.card?.type).toBe("job_card");
    if (afterUnit.card?.type === "job_card") {
      expect(afterUnit.card.mode).toBe("draft");
      expect(afterUnit.card.measurements.every((m) => m.unit === "in")).toBe(true);
    }
  });

  it("asks 'which one?' when an order reference is ambiguous", async () => {
    // Seed a second kurta for Meera so "Meera's kurta" matches 2 orders
    db.prepare(
      `INSERT INTO orders (id, workshop_id, customer_id, code, trade, product, specs, measurements, materials, quantity, due_date, status, priority, created_by, created_at, updated_at)
       VALUES ('ord-tl-extra', 'ws-tailoring', 'cust-meera', 'TL-0099', 'tailoring', 'kurta', '{}', '[]', 'silk', 1, '2026-12-05', 'Assigned', 'normal', 'mem-murugan', ?, ?)`,
    ).run(FIXED_NOW.toISOString(), FIXED_NOW.toISOString());

    const res = await handleUtterance(
      db,
      "mem-murugan",
      "Mark Meera's kurta delivered",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    if (res.card?.type === "clarify") {
      expect(res.card.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("re-prompts and changes nothing when confidence is low or speaker mismatches", async () => {
    const resLow = await handleUtterance(
      db,
      "mem-murugan",
      "New kurta for Meera",
      { confidence: 0.35, engine: "webspeech", now: FIXED_NOW },
    );
    expect(resLow.card).toBeNull();
    expect(resLow.nluEngine).toBe("gate");
    expect(resLow.text).toMatch(/hear|repeat|quiet|clear|கேட்கவில்லை/i);

    const resSpeaker = await handleUtterance(
      db,
      "mem-ramesh",
      "cutting done",
      { confidence: 0.9, engine: "sarvam", speakerMatch: false, now: FIXED_NOW },
    );
    expect(resSpeaker.card).toBeNull();
    expect(resSpeaker.nluEngine).toBe("gate");
    expect(resSpeaker.text.toLowerCase()).toMatch(/voice|குரல்|ramesh/);
  });

  it("asks for clarification when an unknown worker name is given", async () => {
    const res = await handleUtterance(
      db,
      "mem-murugan",
      "New kurta for Meera, 38 inch chest, due Thursday. Give cutting to Zorgon.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    expect(res.card?.type).toBe("clarify");
    if (res.card?.type === "clarify") {
      expect(res.card.options.some((o) => o.label.includes("Ramesh"))).toBe(true);
    }
  });

  it("returns weekly summary matching seeded DB counts", async () => {
    const res = await handleUtterance(db, "mem-venkatesh", "Give me the weekly summary", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(res.card?.type).toBe("summary");
    if (res.card?.type === "summary") {
      expect(res.card.period).toBe("week");
      expect(res.card.activeOrders).toBe(2);
      expect(res.card.overdueOrders).toBe(1);
    }
  });

  it("patches a pending draft on correction before saving", async () => {
    await handleUtterance(
      db,
      "mem-murugan",
      "New kurta for Kavitha, 38 inch chest, 42 inch length, ready by Thursday.",
      { confidence: 0.95, engine: "text", now: FIXED_NOW },
    );

    const patched = await handleUtterance(db, "mem-murugan", "no, 40 inch chest", {
      confidence: 0.95,
      engine: "text",
      now: FIXED_NOW,
    });

    expect(patched.card?.type).toBe("job_card");
    if (patched.card?.type === "job_card") {
      expect(patched.card.mode).toBe("draft");
      expect(patched.card.measurements.find((m) => m.name === "chest")?.value).toBe(40);
    }
  });
});
