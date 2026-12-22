import { describe, expect, it } from "vitest";
import type { Expense } from "@expense/shared";
import { dayHeaderLabel, dhakaDay, dhakaTime, groupByDay } from "./groupByDay";

let n = 0;
function exp(spentAt: string, amount: number): Expense {
  n++;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    groupId: "00000000-0000-4000-8000-000000000000",
    amount,
    currency: "BDT",
    category: "Food",
    note: "",
    paymentMethod: null,
    source: "text",
    rawInput: "",
    receiptKey: null,
    spentAt,
    createdAt: spentAt,
    updatedAt: spentAt,
    deletedAt: null,
  };
}

describe("dhakaDay", () => {
  it("splits at Dhaka midnight (18:00Z)", () => {
    expect(dhakaDay("2026-12-20T17:59:59.999Z")).toBe("2026-12-20");
    expect(dhakaDay("2026-12-20T18:00:00.000Z")).toBe("2026-12-21");
  });

  it("reads explicit offsets", () => {
    expect(dhakaDay("2026-12-21T00:30:00+06:00")).toBe("2026-12-21");
    expect(dhakaDay("2026-12-31T23:30:00+06:00")).toBe("2026-12-31");
  });
});

describe("groupByDay", () => {
  it("puts 17:59Z and 18:00Z in different Dhaka days", () => {
    const a = exp("2026-12-20T18:00:00.000Z", 200);
    const b = exp("2026-12-20T17:59:00.000Z", 100);
    const groups = groupByDay([a, b]);
    expect(groups.map((g) => g.day)).toEqual(["2026-12-21", "2026-12-20"]);
    expect(groups[0]!.items).toEqual([a]);
    expect(groups[1]!.items).toEqual([b]);
  });

  it("computes per-day totals and keeps input order", () => {
    const a = exp("2026-12-21T10:00:00.000Z", 150);
    const b = exp("2026-12-21T04:00:00.000Z", 50.5);
    const c = exp("2026-12-19T04:00:00.000Z", 999);
    const groups = groupByDay([a, b, c]);
    expect(groups).toEqual([
      { day: "2026-12-21", total: 200.5, items: [a, b] },
      { day: "2026-12-19", total: 999, items: [c] },
    ]);
  });

  it("merges a day split across pages (ascending order too)", () => {
    const a = exp("2026-12-01T03:00:00.000Z", 10);
    const b = exp("2026-12-01T09:00:00.000Z", 20);
    const c = exp("2026-12-02T09:00:00.000Z", 30);
    const groups = groupByDay([a, b, c]);
    expect(groups.map((g) => [g.day, g.total, g.items.length])).toEqual([
      ["2026-12-01", 30, 2],
      ["2026-12-02", 30, 1],
    ]);
  });

  it("returns [] for no expenses", () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe("dayHeaderLabel", () => {
  // 2026-12-22 10:00 Dhaka.
  const now = new Date("2026-12-22T04:00:00.000Z");

  it("says Today and Yesterday in Dhaka time", () => {
    expect(dayHeaderLabel("2026-12-22", now)).toBe("Today");
    expect(dayHeaderLabel("2026-12-21", now)).toBe("Yesterday");
  });

  it("uses Dhaka today even when UTC is still the previous day", () => {
    // 2026-12-22 00:30 Dhaka = 2026-12-21 18:30Z.
    const late = new Date("2026-12-21T18:30:00.000Z");
    expect(dayHeaderLabel("2026-12-22", late)).toBe("Today");
  });

  it("formats older days as weekday, day month", () => {
    expect(dayHeaderLabel("2026-12-20", now)).toBe("Sun, 20 Dec");
    expect(dayHeaderLabel("2026-01-05", now)).toBe("Mon, 5 Jan");
  });

  it("adds the year outside the current year", () => {
    expect(dayHeaderLabel("2025-12-31", now)).toBe("Wed, 31 Dec 2025");
  });
});

describe("dhakaTime", () => {
  it("formats 12-hour Dhaka time", () => {
    expect(dhakaTime("2026-12-21T09:45:00.000Z")).toBe("3:45 PM");
    expect(dhakaTime("2026-12-20T18:05:00.000Z")).toBe("12:05 AM");
    expect(dhakaTime("2026-12-21T06:00:00.000Z")).toBe("12:00 PM");
    expect(dhakaTime("2026-12-21T05:59:00.000Z")).toBe("11:59 AM");
  });
});
