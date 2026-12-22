import { describe, expect, it } from "vitest";
import type { Period } from "../../filters/period";
import {
  MAX_CATEGORY_ROWS,
  bucketLabel,
  buildInsights,
  dayLabel,
  type Summary,
} from "./insightsModel";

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

/** Noon in Dhaka on the given date. */
const dhakaNoon = (ymd: string) => new Date(`${ymd}T12:00:00+06:00`);

const THIS_MONTH: Period = { kind: "thisMonth" };

describe("buildInsights — avgPerDay", () => {
  it("divides by the days elapsed in the current period, not the month length", () => {
    const cur = summary([{ key: "Food", total: 1000 }], [{ day: "2026-12-03", total: 1000 }]);
    const m = buildInsights(cur, null, THIS_MONTH, dhakaNoon("2026-12-10"));
    expect(m.avgPerDay).toBe(100); // 10 days elapsed, not 31
  });

  it("uses the full length for a closed period", () => {
    const cur = summary([{ key: "Food", total: 3000 }], [{ day: "2026-11-03", total: 3000 }]);
    const m = buildInsights(cur, null, { kind: "month", year: 2026, month: 11 }, dhakaNoon("2026-12-10"));
    expect(m.avgPerDay).toBe(100); // November has 30 days
  });

  it("counts today on the first Dhaka day of the month (UTC is still the previous day)", () => {
    const cur = summary([{ key: "Food", total: 500 }], [{ day: "2026-12-01", total: 500 }]);
    const now = new Date("2026-11-30T18:30:00Z"); // 00:30 on 1 Dec in Dhaka
    const m = buildInsights(cur, null, THIS_MONTH, now);
    expect(m.avgPerDay).toBe(500);
    expect(m.daily).toHaveLength(1);
  });

  it("for all time, divides by the days from the first expense to today", () => {
    const cur = summary(
      [{ key: "Food", total: 900 }],
      [
        { day: "2026-12-01", total: 400 },
        { day: "2026-12-05", total: 500 },
      ],
    );
    const m = buildInsights(cur, null, { kind: "all" }, dhakaNoon("2026-12-09"));
    expect(m.avgPerDay).toBe(100); // 1..9 Dec = 9 days
    expect(m.daily[0]?.day).toBe("2026-12-01");
    expect(m.daily).toHaveLength(9);
  });

  it("is 0 with no spending", () => {
    const m = buildInsights(summary([]), null, { kind: "all" }, dhakaNoon("2026-12-09"));
    expect(m.avgPerDay).toBe(0);
    expect(m.daily).toEqual([]);
    expect(m.biggestDay).toBeNull();
  });
});

describe("buildInsights — trend buckets", () => {
  it("is daily and zero-filled through today for the current month", () => {
    const cur = summary(
      [{ key: "Food", total: 300 }],
      [
        { day: "2026-12-02", total: 100 },
        { day: "2026-12-04", total: 200 },
      ],
    );
    const m = buildInsights(cur, null, THIS_MONTH, dhakaNoon("2026-12-05"));
    expect(m.bucket).toBe("day");
    expect(m.daily.map((d) => d.total)).toEqual([0, 100, 0, 200, 0]);
    expect(m.daily.map((d) => d.day)).toEqual([
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
    ]);
  });

  it("stays daily at exactly 45 days", () => {
    const cur = summary([{ key: "Food", total: 10 }], [{ day: "2026-11-01", total: 10 }]);
    const m = buildInsights(
      cur,
      null,
      { kind: "custom", from: "2026-10-15", to: "2026-11-28" }, // 45 days
      dhakaNoon("2026-12-10"),
    );
    expect(m.bucket).toBe("day");
    expect(m.daily).toHaveLength(45);
  });

  it("buckets weekly above 45 days", () => {
    const cur = summary([{ key: "Food", total: 10 }], [{ day: "2026-11-01", total: 10 }]);
    const m = buildInsights(
      cur,
      null,
      { kind: "custom", from: "2026-10-15", to: "2026-11-29" }, // 46 days
      dhakaNoon("2026-12-10"),
    );
    expect(m.bucket).toBe("week");
    expect(m.daily).toHaveLength(7); // 6 full weeks + 4 days
  });

  it("weekly buckets start at the range start, run 7 days, and keep the total", () => {
    const cur = summary(
      [{ key: "Food", total: 600 }],
      [
        { day: "2026-09-12", total: 100 }, // first day of the range
        { day: "2026-09-18", total: 200 }, // last day of week 1
        { day: "2026-09-19", total: 300 }, // first day of week 2
      ],
    );
    // last90 ending 10 Dec starts 12 Sep.
    const m = buildInsights(cur, null, { kind: "last90" }, dhakaNoon("2026-12-10"));
    expect(m.bucket).toBe("week");
    expect(m.daily).toHaveLength(13); // 12 full weeks + 6 days
    expect(m.daily[0]).toEqual({ day: "2026-09-12", endDay: "2026-09-18", total: 300 });
    expect(m.daily[1]).toEqual({ day: "2026-09-19", endDay: "2026-09-25", total: 300 });
    expect(m.daily[12]?.endDay).toBe("2026-12-10"); // partial last week ends today
    expect(m.daily.reduce((s, d) => s + d.total, 0)).toBe(600);
  });

  it("biggestDay is the largest single day, even when the chart is weekly", () => {
    const cur = summary(
      [{ key: "Food", total: 600 }],
      [
        { day: "2026-09-12", total: 100 },
        { day: "2026-09-13", total: 150 },
        { day: "2026-09-19", total: 350 },
      ],
    );
    const m = buildInsights(cur, null, { kind: "last90" }, dhakaNoon("2026-12-10"));
    expect(m.biggestDay).toEqual({ day: "2026-09-19", total: 350 });
  });
});

describe("buildInsights — totals and categories", () => {
  it("deltaPct compares with the previous period, null without one", () => {
    const cur = summary([{ key: "Food", total: 1000 }]);
    const now = dhakaNoon("2026-12-10");
    expect(buildInsights(cur, summary([{ key: "Food", total: 800 }]), THIS_MONTH, now).deltaPct).toBe(25);
    expect(buildInsights(cur, summary([]), THIS_MONTH, now).deltaPct).toBeNull();
    expect(buildInsights(cur, null, { kind: "all" }, now).deltaPct).toBeNull();
  });

  it("categories carry share, change vs previous, and New when previous was 0", () => {
    const cur = summary([
      { key: "Food", total: 600 },
      { key: "Transport", total: 300 },
      { key: "Gifts", total: 100 },
    ]);
    const prev = summary([
      { key: "Food", total: 400 },
      { key: "Transport", total: 400 },
    ]);
    const m = buildInsights(cur, prev, THIS_MONTH, dhakaNoon("2026-12-10"));
    expect(m.categories).toEqual([
      { key: "Food", total: 600, share: 0.6, deltaPct: 50, isNew: false },
      { key: "Transport", total: 300, share: 0.3, deltaPct: -25, isNew: false },
      { key: "Gifts", total: 100, share: 0.1, deltaPct: null, isNew: true },
    ]);
  });

  it("no previous period: no change and never New", () => {
    const m = buildInsights(summary([{ key: "Food", total: 10 }]), null, { kind: "all" }, dhakaNoon("2026-12-10"));
    expect(m.categories[0]).toMatchObject({ deltaPct: null, isNew: false });
  });

  it(`shows at most ${MAX_CATEGORY_ROWS} categories and folds the rest into Other`, () => {
    const keys = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
    const cur = summary(keys.map((k, i) => ({ key: k, total: 100 - i })));
    const prev = summary([
      { key: "i", total: 50 },
      { key: "j", total: 50 },
    ]);
    const m = buildInsights(cur, prev, THIS_MONTH, dhakaNoon("2026-12-10"));
    expect(m.categories).toHaveLength(MAX_CATEGORY_ROWS + 1);
    const other = m.categories[MAX_CATEGORY_ROWS]!;
    expect(other).toMatchObject({ isOther: true, otherCount: 2, total: 92 + 91 });
    expect(other.deltaPct).toBe(Math.round(((183 - 100) / 100) * 100));
    // A real category called "Other" never collides with the fold.
    expect(other.key).not.toBe("Other");
  });

  it("ignores zero-total categories and sorts largest first", () => {
    const cur = summary([
      { key: "Small", total: 10 },
      { key: "Zero", total: 0 },
      { key: "Big", total: 90 },
    ]);
    const m = buildInsights(cur, null, THIS_MONTH, dhakaNoon("2026-12-10"));
    expect(m.categories.map((c) => c.key)).toEqual(["Big", "Small"]);
  });
});

describe("labels", () => {
  it("dayLabel is weekday, day, short month", () => {
    expect(dayLabel("2026-12-14")).toBe("Mon 14 Dec");
  });

  it("bucketLabel shows a day or a week range", () => {
    expect(bucketLabel({ day: "2026-12-14", endDay: "2026-12-14", total: 0 }, "day")).toBe("Mon 14 Dec");
    expect(bucketLabel({ day: "2026-12-14", endDay: "2026-12-20", total: 0 }, "week")).toBe("14 – 20 Dec");
    expect(bucketLabel({ day: "2026-12-28", endDay: "2027-01-03", total: 0 }, "week")).toBe(
      "28 Dec – 3 Jan",
    );
  });
});
