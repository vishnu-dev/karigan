import { describe, expect, it } from "vitest";
import { resolveDateExpr } from "@/server/nlu/dates";

// Fixed clock: Monday 2026-11-30
const FIXED_NOW = new Date("2026-11-30T10:00:00Z");

describe("resolveDateExpr", () => {
  it("resolves today, tomorrow, day after tomorrow in English", () => {
    expect(resolveDateExpr("ready today", FIXED_NOW)?.isoDate).toBe("2026-11-30");
    expect(resolveDateExpr("due tomorrow", FIXED_NOW)?.isoDate).toBe("2026-12-01");
    expect(resolveDateExpr("day after tomorrow", FIXED_NOW)?.isoDate).toBe("2026-12-02");
  });

  it("resolves multilingual relative words (Tamil, Hindi, Kannada, Telugu, Malayalam)", () => {
    expect(resolveDateExpr("naalai delivery", FIXED_NOW)?.isoDate).toBe("2026-12-01");
    expect(resolveDateExpr("நாளை delivery", FIXED_NOW)?.isoDate).toBe("2026-12-01");
    expect(resolveDateExpr("innaikku", FIXED_NOW)?.isoDate).toBe("2026-11-30");
    expect(resolveDateExpr("aaj shaam", FIXED_NOW)?.isoDate).toBe("2026-11-30");
    expect(resolveDateExpr("parso tak", FIXED_NOW)?.isoDate).toBe("2026-12-02");
    expect(resolveDateExpr("nale kodabeku", FIXED_NOW)?.isoDate).toBe("2026-12-01");
    expect(resolveDateExpr("repu ivvali", FIXED_NOW)?.isoDate).toBe("2026-12-01");
    expect(resolveDateExpr("naale ready", FIXED_NOW)?.isoDate).toBe("2026-12-01");
  });

  it("treats Hindi 'kal' as tomorrow for future-facing intents and marks ambiguous", () => {
    const res = resolveDateExpr("kal delivery hai", FIXED_NOW);
    expect(res?.isoDate).toBe("2026-12-01");
    expect(res?.ambiguous).toBe(true);
  });

  it("resolves weekday names and 'next Friday'", () => {
    // 2026-11-30 is Monday -> Thursday is 2026-12-03, Friday is 2026-12-04
    expect(resolveDateExpr("ready by Thursday", FIXED_NOW)?.isoDate).toBe("2026-12-03");
    expect(resolveDateExpr("Friday delivery", FIXED_NOW)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("delivery next Friday", FIXED_NOW)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("vellikkizhamai delivery", FIXED_NOW)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("shukravaar ko", FIXED_NOW)?.isoDate).toBe("2026-12-04");
  });

  it("resolves explicit dates like '4 December' or '2026-12-10'", () => {
    expect(resolveDateExpr("by 4 December", FIXED_NOW)?.isoDate).toBe("2026-12-04");
    expect(resolveDateExpr("due 15 Dec", FIXED_NOW)?.isoDate).toBe("2026-12-15");
    expect(resolveDateExpr("due 2026-12-10", FIXED_NOW)?.isoDate).toBe("2026-12-10");
  });

  it("returns null when no date expression is present", () => {
    expect(resolveDateExpr("38 chest 42 length kurta", FIXED_NOW)).toBeNull();
  });
});
