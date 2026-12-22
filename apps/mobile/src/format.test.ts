import { describe, expect, it } from "vitest";
import type { Expense } from "@expense/shared";
import { expenseTitle, formatDay, formatMonthLabel } from "./format";

describe("formatDay", () => {
  // Month abbreviation spelling ("Sep" vs "Sept") is ICU/locale-build
  // dependent, so assert the day-roll logic (the Asia/Dhaka shift) rather than
  // the exact glyphs.
  it("renders an instant in Asia/Dhaka (+06:00)", () => {
    // 2026-09-25T18:30Z is 2026-09-26 00:30 in Dhaka → next day.
    expect(formatDay("2026-09-25T18:30:00.000Z")).toMatch(/^26 Sep/);
    // Same UTC day, well before the +6h roll → still the 25th.
    expect(formatDay("2026-09-25T10:00:00.000Z")).toMatch(/^25 Sep/);
  });
});

describe("formatMonthLabel", () => {
  it("renders month + year from a 1-12 month", () => {
    expect(formatMonthLabel(2026, 9)).toBe("September 2026");
    expect(formatMonthLabel(2026, 1)).toBe("January 2026");
    expect(formatMonthLabel(2025, 12)).toBe("December 2025");
  });
});

describe("expenseTitle", () => {
  const base = { category: "Food", note: "" } as Expense;
  it("uses the note when present", () => {
    expect(expenseTitle({ ...base, note: "Lunch at Star" })).toBe("Lunch at Star");
  });
  it("falls back to the category", () => {
    expect(expenseTitle(base)).toBe("Food");
  });
});
