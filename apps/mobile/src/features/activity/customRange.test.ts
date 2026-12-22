import { describe, expect, it } from "vitest";
import { parseAmountInput, parseCustomRange, periodToYmdRange, samePeriod } from "./customRange";

describe("parseCustomRange", () => {
  it("accepts a valid range", () => {
    expect(parseCustomRange("2026-12-01", "2026-12-15")).toEqual({
      ok: true,
      period: { kind: "custom", from: "2026-12-01", to: "2026-12-15" },
    });
  });

  it("swaps to < from", () => {
    expect(parseCustomRange(" 2026-12-15 ", "2026-12-01")).toEqual({
      ok: true,
      period: { kind: "custom", from: "2026-12-01", to: "2026-12-15" },
    });
  });

  it("rejects bad format and impossible dates per field", () => {
    expect(parseCustomRange("2026-1-01", "2026-12-01")).toMatchObject({ ok: false, field: "from" });
    expect(parseCustomRange("2026-02-30", "2026-12-01")).toMatchObject({ ok: false, field: "from" });
    expect(parseCustomRange("2026-12-01", "")).toMatchObject({ ok: false, field: "to" });
    expect(parseCustomRange("2026-12-01", "2026-13-01")).toMatchObject({ ok: false, field: "to" });
  });

  it("accepts a leap day", () => {
    expect(parseCustomRange("2028-02-29", "2028-02-29").ok).toBe(true);
  });
});

describe("periodToYmdRange", () => {
  const now = new Date("2026-12-22T04:00:00.000Z");

  it("gives inclusive Dhaka dates", () => {
    expect(periodToYmdRange({ kind: "thisMonth" }, now)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodToYmdRange({ kind: "custom", from: "2026-11-03", to: "2026-11-09" }, now)).toEqual({
      from: "2026-11-03",
      to: "2026-11-09",
    });
  });

  it("is null for all time", () => {
    expect(periodToYmdRange({ kind: "all" }, now)).toBeNull();
  });
});

describe("samePeriod", () => {
  const now = new Date("2026-12-22T04:00:00.000Z");
  it("compares resolved ranges", () => {
    expect(samePeriod({ kind: "thisMonth" }, { kind: "month", year: 2026, month: 12 }, now)).toBe(true);
    expect(samePeriod({ kind: "lastMonth" }, { kind: "month", year: 2026, month: 12 }, now)).toBe(false);
    expect(samePeriod({ kind: "all" }, { kind: "all" }, now)).toBe(true);
  });
});

describe("parseAmountInput", () => {
  it("is undefined for empty and garbage, a number otherwise", () => {
    expect(parseAmountInput("")).toBeUndefined();
    expect(parseAmountInput("  ")).toBeUndefined();
    expect(parseAmountInput("abc")).toBeUndefined();
    expect(parseAmountInput("1,250")).toBe(1250);
    expect(parseAmountInput("৳ 99.5")).toBe(99.5);
    expect(parseAmountInput("0")).toBe(0);
  });
});
