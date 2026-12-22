import { describe, expect, it } from "vitest";
import {
  comparableWindow,
  comparedWithLabel,
  monthsWithData,
  periodLabel,
  previousPeriod,
  resolvePeriod,
} from "./period";

const NOW = new Date("2026-12-22T10:00:00Z");

describe("resolvePeriod", () => {
  it("thisMonth is the Dhaka calendar month", () => {
    expect(resolvePeriod({ kind: "thisMonth" }, NOW)).toEqual({
      from: "2026-11-30T18:00:00.000Z",
      to: "2026-12-31T18:00:00.000Z",
    });
  });
  it("lastMonth", () => {
    expect(resolvePeriod({ kind: "lastMonth" }, NOW)).toEqual({
      from: "2026-10-31T18:00:00.000Z",
      to: "2026-11-30T18:00:00.000Z",
    });
  });
  it("month", () => {
    expect(resolvePeriod({ kind: "month", year: 2026, month: 1 }, NOW)).toEqual({
      from: "2025-12-31T18:00:00.000Z",
      to: "2026-01-31T18:00:00.000Z",
    });
  });
  it("last7 = today + 6 previous Dhaka days", () => {
    expect(resolvePeriod({ kind: "last7" }, NOW)).toEqual({
      from: "2026-12-15T18:00:00.000Z",
      to: "2026-12-22T18:00:00.000Z",
    });
  });
  it("last30 and last90", () => {
    expect(resolvePeriod({ kind: "last30" }, NOW).from).toBe("2026-11-22T18:00:00.000Z");
    expect(resolvePeriod({ kind: "last90" }, NOW).from).toBe("2026-09-23T18:00:00.000Z");
    expect(resolvePeriod({ kind: "last90" }, NOW).to).toBe("2026-12-22T18:00:00.000Z");
  });
  it("last7 uses the Dhaka day, not the UTC day", () => {
    const lateUtc = new Date("2026-12-22T20:00:00Z"); // 02:00 Dec 23 Dhaka
    expect(resolvePeriod({ kind: "last7" }, lateUtc).to).toBe("2026-12-23T18:00:00.000Z");
  });
  it("thisYear and year", () => {
    expect(resolvePeriod({ kind: "thisYear" }, NOW)).toEqual({
      from: "2025-12-31T18:00:00.000Z",
      to: "2026-12-31T18:00:00.000Z",
    });
    expect(resolvePeriod({ kind: "year", year: 2025 }, NOW)).toEqual({
      from: "2024-12-31T18:00:00.000Z",
      to: "2025-12-31T18:00:00.000Z",
    });
  });
  it("custom is inclusive of the end day", () => {
    const r = resolvePeriod({ kind: "custom", from: "2026-12-03", to: "2026-12-18" }, NOW);
    expect(r.from).toBe("2026-12-02T18:00:00.000Z");
    expect(r.to).toBe("2026-12-18T18:00:00.000Z");
  });
  it("all is unbounded", () => {
    expect(resolvePeriod({ kind: "all" }, NOW)).toEqual({ from: null, to: null });
  });
  it("23:30 Dhaka on 30 Nov belongs to November", () => {
    const { from } = resolvePeriod({ kind: "thisMonth" }, NOW);
    expect("2026-11-30T17:30:00Z" < from!).toBe(true);
  });
});

describe("previousPeriod", () => {
  it("thisMonth/lastMonth/month give the previous month", () => {
    expect(previousPeriod({ kind: "thisMonth" }, NOW)).toEqual({ kind: "month", year: 2026, month: 11 });
    expect(previousPeriod({ kind: "lastMonth" }, NOW)).toEqual({ kind: "month", year: 2026, month: 10 });
    expect(previousPeriod({ kind: "month", year: 2026, month: 1 }, NOW)).toEqual({
      kind: "month",
      year: 2025,
      month: 12,
    });
  });
  it("last30 is the 30 days before", () => {
    expect(previousPeriod({ kind: "last30" }, NOW)).toEqual({
      kind: "custom",
      from: "2026-10-24",
      to: "2026-11-22",
    });
  });
  it("last7 is the 7 days before", () => {
    expect(previousPeriod({ kind: "last7" }, NOW)).toEqual({
      kind: "custom",
      from: "2026-12-09",
      to: "2026-12-15",
    });
  });
  it("custom is the same number of days immediately before", () => {
    expect(previousPeriod({ kind: "custom", from: "2026-12-03", to: "2026-12-18" }, NOW)).toEqual({
      kind: "custom",
      from: "2026-11-17",
      to: "2026-12-02",
    });
  });
  it("thisYear/year give the previous year; all is null", () => {
    expect(previousPeriod({ kind: "thisYear" }, NOW)).toEqual({ kind: "year", year: 2025 });
    expect(previousPeriod({ kind: "year", year: 2025 }, NOW)).toEqual({ kind: "year", year: 2024 });
    expect(previousPeriod({ kind: "all" }, NOW)).toBeNull();
  });
});

describe("periodLabel", () => {
  it("months", () => {
    expect(periodLabel({ kind: "month", year: 2026, month: 1 }, NOW)).toBe("January 2026");
    expect(periodLabel({ kind: "thisMonth" }, NOW)).toBe("December 2026");
    expect(periodLabel({ kind: "lastMonth" }, NOW)).toBe("November 2026");
  });
  it("rolling, year, all", () => {
    expect(periodLabel({ kind: "last7" }, NOW)).toBe("Last 7 days");
    expect(periodLabel({ kind: "last30" }, NOW)).toBe("Last 30 days");
    expect(periodLabel({ kind: "last90" }, NOW)).toBe("Last 90 days");
    expect(periodLabel({ kind: "thisYear" }, NOW)).toBe("2026");
    expect(periodLabel({ kind: "year", year: 2025 }, NOW)).toBe("2025");
    expect(periodLabel({ kind: "all" }, NOW)).toBe("All time");
  });
  it("custom ranges", () => {
    expect(periodLabel({ kind: "custom", from: "2026-12-03", to: "2026-12-18" }, NOW)).toBe("3 – 18 Dec");
    expect(periodLabel({ kind: "custom", from: "2026-11-28", to: "2026-12-03" }, NOW)).toBe("28 Nov – 3 Dec");
    expect(periodLabel({ kind: "custom", from: "2025-12-28", to: "2026-01-03" }, NOW)).toBe(
      "28 Dec 2025 – 3 Jan 2026",
    );
  });
});

describe("monthsWithData", () => {
  it("returns distinct Dhaka-local months, newest first", () => {
    expect(
      monthsWithData([
        "2026-11-30T17:30:00Z", // Nov 30 23:30 Dhaka
        "2026-11-30T18:30:00Z", // Dec 1 00:30 Dhaka
        "2026-12-10T05:00:00Z",
        "2025-12-01T00:00:00Z",
      ]),
    ).toEqual([
      { year: 2026, month: 12 },
      { year: 2026, month: 11 },
      { year: 2025, month: 12 },
    ]);
  });
  it("empty", () => {
    expect(monthsWithData([])).toEqual([]);
  });
});

describe("comparableWindow", () => {
  const dhaka = (s: string) => new Date(`${s}+06:00`);

  it("day 3 of an open month compares with the first 3 days of the previous month", () => {
    const c = comparableWindow({ kind: "thisMonth" }, dhaka("2026-12-03T09:00:00"));
    expect(c).toEqual({ period: { kind: "custom", from: "2026-11-01", to: "2026-11-03" }, partial: true, full: { kind: "month", year: 2026, month: 11 } });
  });

  it("an explicit month containing now is open too", () => {
    const c = comparableWindow({ kind: "month", year: 2026, month: 12 }, dhaka("2026-12-03T23:30:00"));
    expect(c?.period).toEqual({ kind: "custom", from: "2026-11-01", to: "2026-11-03" });
  });

  it("last day of a 31-day month clamps to the 30-day previous month (full, not partial)", () => {
    const c = comparableWindow({ kind: "thisMonth" }, dhaka("2026-12-31T22:00:00"));
    expect(c).toEqual({ period: { kind: "month", year: 2026, month: 11 }, partial: false, full: { kind: "month", year: 2026, month: 11 } });
  });

  it("last day of a 30-day month compares with the first 30 days of a 31-day month", () => {
    const c = comparableWindow({ kind: "thisMonth" }, dhaka("2026-11-30T12:00:00"));
    expect(c?.period).toEqual({ kind: "custom", from: "2026-10-01", to: "2026-10-30" });
    expect(c?.partial).toBe(true);
  });

  it("March 31 clamps to all of February", () => {
    const c = comparableWindow({ kind: "thisMonth" }, dhaka("2027-03-31T12:00:00"));
    expect(c).toMatchObject({ period: { kind: "month", year: 2027, month: 2 }, partial: false });
  });

  it("closed periods are unchanged", () => {
    const now = dhaka("2026-12-03T09:00:00");
    expect(comparableWindow({ kind: "lastMonth" }, now)).toEqual({
      period: { kind: "month", year: 2026, month: 10 },
      partial: false,
      full: { kind: "month", year: 2026, month: 10 },
    });
    expect(comparableWindow({ kind: "month", year: 2026, month: 6 }, now)?.partial).toBe(false);
  });

  it("rolling windows compare with the full previous window", () => {
    const now = dhaka("2026-12-03T09:00:00");
    expect(comparableWindow({ kind: "last7" }, now)).toEqual({
      period: previousPeriod({ kind: "last7" }, now),
      partial: false,
      full: previousPeriod({ kind: "last7" }, now),
    });
  });

  it("this year compares with the same elapsed days of last year", () => {
    const c = comparableWindow({ kind: "thisYear" }, dhaka("2026-02-10T09:00:00"));
    expect(c?.period).toEqual({ kind: "custom", from: "2025-01-01", to: "2025-02-10" });
  });

  it("all has no delta", () => {
    expect(comparableWindow({ kind: "all" }, dhaka("2026-12-03T09:00:00"))).toBeNull();
  });
});

describe("comparedWithLabel", () => {
  it("names the whole period, or the same days when cut short", () => {
    expect(comparedWithLabel("Nov", false)).toBe("Nov");
    expect(comparedWithLabel("Nov", true)).toBe("the same days in Nov");
  });
});
