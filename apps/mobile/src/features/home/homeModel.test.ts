import { describe, expect, it } from "vitest";
import {
  OTHER_KEY,
  avgPerDay,
  buildHomeModel,
  buildSpark,
  elapsedDays,
  greetingFor,
  sparkPeriod,
  type Summary,
} from "./homeModel";
import { categoryLabel } from "../shared/spend";

function summary(
  byCategory: { key: string; total: number }[],
  daily: { day: string; total: number }[] = [],
): Summary {
  const total = byCategory.reduce((s, c) => s + c.total, 0);
  return {
    total,
    count: byCategory.length,
    currency: "BDT",
    byCategory: byCategory.map((c) => ({ ...c, count: 1 })),
    byPaymentMethod: [],
    daily: daily.map((d) => ({ ...d, count: 1 })),
  };
}

const EMPTY = summary([]);

describe("buildHomeModel", () => {
  it("deltaPct is null when the previous total is 0", () => {
    const m = buildHomeModel(summary([{ key: "Food", total: 500 }]), EMPTY);
    expect(m.deltaPct).toBeNull();
  });

  it("deltaPct is the rounded percent change vs the previous total", () => {
    const prev = summary([{ key: "Food", total: 1000 }]);
    expect(buildHomeModel(summary([{ key: "Food", total: 1120 }]), prev).deltaPct).toBe(12);
    expect(buildHomeModel(summary([{ key: "Food", total: 800 }]), prev).deltaPct).toBe(-20);
    expect(buildHomeModel(EMPTY, prev).deltaPct).toBe(-100);
  });

  it("shares sum to 1 within 0.001", () => {
    const m = buildHomeModel(
      summary([
        { key: "Food", total: 333 },
        { key: "Rent", total: 333 },
        { key: "Bills", total: 334 },
      ]),
      EMPTY,
    );
    const sum = m.topCategories.reduce((s, c) => s + c.share, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(0.001);
  });

  it("folds more than 4 categories into Other, largest first", () => {
    const m = buildHomeModel(
      summary([
        { key: "a", total: 10 },
        { key: "b", total: 50 },
        { key: "c", total: 40 },
        { key: "d", total: 30 },
        { key: "e", total: 20 },
        { key: "f", total: 5 },
      ]),
      EMPTY,
    );
    expect(m.topCategories.map((c) => c.key)).toEqual(["b", "c", "d", "e", OTHER_KEY]);
    expect(m.topCategories[4]).toMatchObject({ total: 15, isOther: true });
    const sum = m.topCategories.reduce((s, c) => s + c.share, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(0.001);
  });

  it("keeps exactly 4 categories without an Other row", () => {
    const m = buildHomeModel(
      summary([
        { key: "a", total: 1 },
        { key: "b", total: 2 },
        { key: "c", total: 3 },
        { key: "d", total: 4 },
      ]),
      EMPTY,
    );
    expect(m.topCategories).toHaveLength(4);
    expect(m.topCategories.some((c) => c.isOther)).toBe(false);
  });

  it("has no categories and a zero total for an empty month", () => {
    const m = buildHomeModel(EMPTY, EMPTY);
    expect(m.total).toBe(0);
    expect(m.topCategories).toEqual([]);
  });

  it("falls back to the current month's daily series for the spark", () => {
    const cur = summary([{ key: "Food", total: 30 }], [
      { day: "2026-12-01", total: 10 },
      { day: "2026-12-02", total: 20 },
    ]);
    expect(buildHomeModel(cur, EMPTY).dailySpark).toEqual([10, 20]);
  });

  it("uses a zero-filled spark when a spark summary is given", () => {
    const spark = summary([], [{ day: "2026-12-21", total: 7 }]);
    const m = buildHomeModel(summary([{ key: "x", total: 7 }]), EMPTY, {
      summary: spark,
      endDay: "2026-12-22",
      days: 3,
    });
    expect(m.dailySpark).toEqual([0, 7, 0]);
  });
});

describe("buildSpark", () => {
  it("zero-fills a fixed window ending on endDay, across a month boundary", () => {
    const s = buildSpark(
      [
        { day: "2026-11-30", total: 5, count: 1 },
        { day: "2026-12-02", total: 9, count: 1 },
        { day: "2026-11-01", total: 99, count: 1 }, // outside the window
      ],
      "2026-12-02",
      4,
    );
    expect(s).toEqual([0, 5, 0, 9]);
  });
});

describe("sparkPeriod", () => {
  const now = new Date("2026-12-22T10:00:00Z"); // 16:00 Dhaka, 22 Dec

  it("ends today for the current month", () => {
    expect(sparkPeriod({ year: 2026, month: 12 }, now)).toEqual({
      period: { kind: "custom", from: "2026-11-23", to: "2026-12-22" },
      endDay: "2026-12-22",
    });
  });

  it("ends on the last day of a past month", () => {
    expect(sparkPeriod({ year: 2026, month: 2 }, now)).toEqual({
      period: { kind: "custom", from: "2026-01-30", to: "2026-02-28" },
      endDay: "2026-02-28",
    });
  });

  it("uses the Dhaka date, not UTC, near midnight", () => {
    // 19:30 UTC on 31 Dec = 01:30 Dhaka on 1 Jan.
    const late = new Date("2026-12-31T19:30:00Z");
    expect(sparkPeriod({ year: 2027, month: 1 }, late).endDay).toBe("2027-01-01");
  });
});

describe("avgPerDay", () => {
  const now = new Date("2026-12-22T10:00:00Z"); // 22 Dec in Dhaka

  it("divides by days elapsed in the current month", () => {
    expect(avgPerDay(2200, { year: 2026, month: 12 }, now)).toBe(100);
  });

  it("divides by the full month length for a past month", () => {
    expect(avgPerDay(3000, { year: 2026, month: 11 }, now)).toBe(100);
    expect(avgPerDay(2900, { year: 2024, month: 2 }, now)).toBe(100); // leap year
  });

  it("counts the first day of the month as one elapsed day", () => {
    const first = new Date("2026-11-30T18:30:00Z"); // 00:30 Dhaka, 1 Dec
    expect(avgPerDay(450, { year: 2026, month: 12 }, first)).toBe(450);
  });

  it("is 0 for a future month or an empty total", () => {
    expect(avgPerDay(500, { year: 2027, month: 1 }, now)).toBe(0);
    expect(avgPerDay(0, { year: 2026, month: 12 }, now)).toBe(0);
  });
});

describe("elapsedDays", () => {
  const now = new Date("2026-12-22T10:00:00Z");

  it("counts today in the current month, all days of a past one, none ahead", () => {
    expect(elapsedDays({ year: 2026, month: 12 }, now)).toBe(22);
    expect(elapsedDays({ year: 2026, month: 11 }, now)).toBe(30);
    expect(elapsedDays({ year: 2027, month: 1 }, now)).toBe(0);
  });
});

describe("categoryLabel", () => {
  it("capitalizes the first letter only, and names a missing category", () => {
    expect(categoryLabel("loan repayment")).toBe("Loan repayment");
    expect(categoryLabel("bKash fee")).toBe("BKash fee");
    expect(categoryLabel(" undefined ")).toBe("Uncategorized");
  });
});

describe("greetingFor", () => {
  it("follows the Dhaka hour", () => {
    expect(greetingFor(new Date("2026-12-22T02:00:00Z"))).toBe("Good morning"); // 08:00
    expect(greetingFor(new Date("2026-12-22T08:00:00Z"))).toBe("Good afternoon"); // 14:00
    expect(greetingFor(new Date("2026-12-22T13:00:00Z"))).toBe("Good evening"); // 19:00
    expect(greetingFor(new Date("2026-12-21T19:00:00Z"))).toBe("Good evening"); // 01:00
  });
});
