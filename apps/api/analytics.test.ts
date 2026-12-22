import { describe, it, expect, vi } from "vitest";
import { drizzle } from "drizzle-orm/neon-http";
import { db as schema } from "@expense/shared";

// A real Drizzle instance with no connection: builders render SQL via .toSQL().
vi.mock("./lib/db.js", () => ({ getDb: () => drizzle.mock({ schema }) }));

const a = await import("./lib/analytics.js");

const range = {
  from: new Date("2026-12-01T00:00:00+06:00"),
  to: new Date("2027-01-01T00:00:00+06:00"),
};
const OWNER = "user_abc";

/** Every tool query must be owner-scoped and exclude tombstones. */
function expectScoped(q: { toSQL(): { sql: string; params: unknown[] } }) {
  const { sql, params } = q.toSQL();
  expect(sql).toMatch(/"owner_id" = \$\d+/);
  expect(sql).toMatch(/"deleted_at" is null/i);
  expect(sql).toMatch(/"spent_at" >= \$\d+/);
  expect(sql).toMatch(/"spent_at" < \$\d+/);
  expect(params).toContain(OWNER);
  return { sql, params };
}

describe("clampRange", () => {
  it("returns the request range when the args reach past both ends", () => {
    const r = a.clampRange(
      { from: "2026-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" },
      range,
    );
    expect(r).toEqual(range);
  });

  it("defaults missing args to the request range", () => {
    expect(a.clampRange({}, range)).toEqual(range);
  });

  it("keeps an inner window as-is", () => {
    const inner = { from: "2026-12-10T00:00:00Z", to: "2026-12-11T00:00:00Z" };
    expect(a.clampRange(inner, range)).toEqual({
      from: new Date(inner.from),
      to: new Date(inner.to),
    });
  });

  it("collapses a window fully outside the range to an empty range", () => {
    const r = a.clampRange(
      { from: "2025-01-01T00:00:00Z", to: "2025-02-01T00:00:00Z" },
      range,
    );
    expect(r.from.getTime()).toBe(r.to.getTime());
  });
});

describe("tool SQL is owner-scoped and range-clamped", () => {
  it("breakdown by category", () => {
    const { sql } = expectScoped(a.breakdownQuery(OWNER, range, { by: "category" }, "Asia/Dhaka"));
    expect(sql).toMatch(/limit \$\d+/i);
  });

  it("breakdown by day buckets in the given timezone", () => {
    const { sql, params } = expectScoped(
      a.breakdownQuery(OWNER, range, { by: "day" }, "Asia/Dhaka"),
    );
    // Drizzle leaves select-list columns unqualified for a single-table query.
    expect(sql).toMatch(/date_trunc\('day', ("expenses"\.)?"spent_at" AT TIME ZONE \$\d+\)/);
    expect(params).toContain("Asia/Dhaka");
    // Grouped by ordinal so the tz bind param is not repeated in GROUP BY.
    expect(sql).toMatch(/group by 1/i);
  });

  it("breakdown by week and month use the matching date_trunc unit", () => {
    expect(a.breakdownQuery(OWNER, range, { by: "week" }, "Asia/Dhaka").toSQL().sql).toContain(
      "date_trunc('week'",
    );
    expect(a.breakdownQuery(OWNER, range, { by: "month" }, "Asia/Dhaka").toSQL().sql).toContain(
      "date_trunc('month'",
    );
  });

  it("totalSpend with a category filter matches case-insensitively", () => {
    const { sql, params } = expectScoped(a.totalSpendQuery(OWNER, range, { category: "food" }));
    expect(sql).toMatch(/lower\("expenses"\."category"\) = lower\(\$\d+\)/);
    expect(params).toContain("food");
  });

  it("topExpenses category filter is case-insensitive too", () => {
    const { sql } = expectScoped(a.topExpensesQuery(OWNER, range, { category: "FOOD" }));
    expect(sql).toMatch(/lower\("expenses"\."category"\) = lower\(\$\d+\)/);
  });

  it("time breakdowns order by bucket key desc with cap+1; categories by total with 13", () => {
    const day = a.breakdownQuery(OWNER, range, { by: "day" }, "Asia/Dhaka").toSQL();
    expect(day.sql).toMatch(/order by 1 desc/i);
    expect(day.params).toContain(32);
    expect(a.breakdownQuery(OWNER, range, { by: "week" }, "Asia/Dhaka").toSQL().params).toContain(27);
    expect(a.breakdownQuery(OWNER, range, { by: "month" }, "Asia/Dhaka").toSQL().params).toContain(25);
    const cat = a.breakdownQuery(OWNER, range, { by: "category" }, "Asia/Dhaka").toSQL();
    expect(cat.sql).toMatch(/order by sum\("expenses"\."amount"\) desc/i);
    expect(cat.params).toContain(13);
  });

  it("topExpenses clamps the limit to 10", () => {
    const { params } = expectScoped(a.topExpensesQuery(OWNER, range, { limit: 50 }));
    expect(params).toContain(10);
    expect(params).not.toContain(50);
  });

  it("searchExpenses escapes LIKE wildcards in the query", () => {
    const { sql, params } = expectScoped(
      a.searchExpensesQuery(OWNER, range, { query: "50%_off\\x" }),
    );
    expect(sql).toMatch(/ilike/i);
    expect(params).toContain("%50\\%\\_off\\\\x%");
  });

  it("clamps tool args into the request range", () => {
    const { params } = a
      .totalSpendQuery(OWNER, range, { from: "2020-01-01T00:00:00Z", to: "2030-01-01T00:00:00Z" })
      .toSQL();
    const dates = params.filter((p): p is string => typeof p === "string" && /^\d{4}-/.test(p));
    expect(dates).toEqual([range.from.toISOString(), range.to.toISOString()]);
  });
});

describe("clampFlags", () => {
  it("is empty when no window is requested or it fits", () => {
    expect(a.clampFlags({}, range)).toEqual({});
    expect(a.clampFlags({ from: "2026-12-10T00:00:00Z" }, range)).toEqual({});
  });
  it("marks a narrowed window as clamped and a disjoint one as outsideRange", () => {
    expect(a.clampFlags({ from: "2026-11-01T00:00:00Z" }, range)).toEqual({ clamped: true });
    expect(
      a.clampFlags({ from: "2026-11-01T00:00:00Z", to: "2026-11-20T00:00:00Z" }, range),
    ).toEqual({ clamped: true, outsideRange: true });
  });
});

describe("escapeLike", () => {
  it("escapes %, _ and backslash", () => {
    expect(a.escapeLike("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });
});

describe("ask usage claim SQL", () => {
  it("is a single owner-keyed UPDATE guarded by the day/limit check, returning usage", async () => {
    const { claimAskSlotQuery } = await import("./lib/askUsage.js");
    const { sql, params } = claimAskSlotQuery(OWNER, "2026-12-22", 30).toSQL();
    expect(sql).toMatch(/^update "users" set "usage" = /i);
    expect(sql).toMatch(/"users"\."id" = \$\d+/);
    expect(sql).toMatch(/is distinct from/i);
    expect(sql).toMatch(/< \$\d+/);
    expect(sql).toMatch(/returning "usage"/i);
    expect(params).toEqual(expect.arrayContaining([OWNER, "2026-12-22", 30]));
  });
});

describe("compareRange", () => {
  it("extends the range back by one range-length window", () => {
    const r = a.compareRange(range);
    expect(r.to).toEqual(range.to);
    expect(r.from).toEqual(new Date("2026-10-31T00:00:00+06:00"));
  });

  it("looks back at least 31 days so last month is whole after a short month", () => {
    for (const [from, to, prevFrom] of [
      ["2027-02-01T00:00:00+06:00", "2027-03-01T00:00:00+06:00", "2027-01-01T00:00:00+06:00"],
      ["2026-11-01T00:00:00+06:00", "2026-12-01T00:00:00+06:00", "2026-10-01T00:00:00+06:00"],
    ] as const) {
      const r = a.compareRange({ from: new Date(from), to: new Date(to) });
      const prev = a.clampRange({ from: prevFrom, to: from }, r);
      expect(prev).toEqual({ from: new Date(prevFrom), to: new Date(from) });
    }
  });

  it("covers all of last month for a this-month range", () => {
    const r = a.clampRange(
      { from: "2026-11-01T00:00:00+06:00", to: "2026-12-01T00:00:00+06:00" },
      a.compareRange(range),
    );
    expect(r).toEqual({
      from: new Date("2026-11-01T00:00:00+06:00"),
      to: new Date("2026-12-01T00:00:00+06:00"),
    });
  });
});
