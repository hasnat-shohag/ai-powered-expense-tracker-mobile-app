import { describe, it, expect } from "vitest";
import { buildSearchSql, buildSummarySql, monthRangeUtc, previousMonth } from "./searchSql";
import { DEFAULT_FILTERS, type FilterState } from "../filters/filters";
import { resolvePeriod } from "../filters/period";

const ALL: FilterState = { ...DEFAULT_FILTERS, period: { kind: "all" } };

describe("buildSearchSql", () => {
  it("all-time default: active rows, newest first, just the limit bound", () => {
    const { sql, args } = buildSearchSql(ALL, 30);
    expect(sql).toContain("deleted_at IS NULL");
    expect(sql).toContain("ORDER BY spent_at DESC, id DESC LIMIT ?");
    expect(args).toEqual([30]);
  });

  it("binds the resolved period window", () => {
    const f: FilterState = { ...ALL, period: { kind: "month", year: 2026, month: 10 } };
    const { start, end } = monthRangeUtc({ year: 2026, month: 10 });
    const { sql, args } = buildSearchSql(f, 50);
    expect(sql).toContain("spent_at >= ? AND spent_at < ?");
    expect(args).toEqual([start, end, 50]);
    expect(resolvePeriod(f.period)).toEqual({ from: start, to: end });
  });

  it("expands categories to IN with one ? per value", () => {
    const { sql, args } = buildSearchSql({ ...ALL, categories: ["Food", "Transport"] }, 10);
    expect(sql).toContain("category IN (?,?)");
    expect(args).toEqual(["Food", "Transport", 10]);
  });

  it("payment methods: unknown + named matches NULL or IN", () => {
    const { sql, args } = buildSearchSql({ ...ALL, paymentMethods: ["unknown", "cash"] }, 10);
    expect(sql).toContain("(payment_method IS NULL OR payment_method IN (?))");
    expect(args).toEqual(["cash", 10]);
  });

  it("payment methods: unknown alone is IS NULL with no bound value", () => {
    const { sql, args } = buildSearchSql({ ...ALL, paymentMethods: ["unknown"] }, 10);
    expect(sql).toContain("payment_method IS NULL");
    expect(sql).not.toContain("payment_method IN");
    expect(args).toEqual([10]);
  });

  it("payment methods: named only is IN", () => {
    const { sql, args } = buildSearchSql({ ...ALL, paymentMethods: ["cash", "card"] }, 10);
    expect(sql).toContain("payment_method IN (?,?)");
    expect(args).toEqual(["cash", "card", 10]);
  });

  it("sources IN", () => {
    const { sql, args } = buildSearchSql({ ...ALL, sources: ["text", "voice"] }, 10);
    expect(sql).toContain("source IN (?,?)");
    expect(args).toEqual(["text", "voice", 10]);
  });

  it("min and max amount", () => {
    const { sql, args } = buildSearchSql({ ...ALL, minAmount: 100, maxAmount: 900 }, 10);
    expect(sql).toContain("amount >= ?");
    expect(sql).toContain("amount <= ?");
    expect(args).toEqual([100, 900, 10]);
  });

  it("minAmount 0 is still applied", () => {
    const { sql, args } = buildSearchSql({ ...ALL, minAmount: 0 }, 10);
    expect(sql).toContain("amount >= ?");
    expect(args).toEqual([0, 10]);
  });

  it("search matches note and category only", () => {
    const { sql, args } = buildSearchSql({ ...ALL, search: " cafe " }, 10);
    expect(sql).toContain("(note LIKE ? OR category LIKE ?)");
    expect(sql).not.toContain("raw_input LIKE");
    expect(args).toEqual(["%cafe%", "%cafe%", 10]);
  });

  it.each([
    ["newest", "ORDER BY spent_at DESC, id DESC"],
    ["oldest", "ORDER BY spent_at ASC, id ASC"],
    ["highest", "ORDER BY amount DESC, id DESC"],
    ["lowest", "ORDER BY amount ASC, id ASC"],
  ] as const)("sort %s", (sort, order) => {
    const { sql } = buildSearchSql({ ...ALL, sort }, 10);
    expect(sql).toContain(`${order} LIMIT ?`);
  });

  it("keyset cursor for newest", () => {
    const cursor = { spentAt: "2026-10-09T10:00:00.000Z", amount: 5, id: "a" };
    const { sql, args } = buildSearchSql(ALL, 10, cursor);
    expect(sql).toContain("(spent_at < ? OR (spent_at = ? AND id < ?))");
    expect(args).toEqual([cursor.spentAt, cursor.spentAt, "a", 10]);
  });

  it("keyset cursor for oldest mirrors with >", () => {
    const cursor = { spentAt: "t", amount: 5, id: "a" };
    const { sql, args } = buildSearchSql({ ...ALL, sort: "oldest" }, 10, cursor);
    expect(sql).toContain("(spent_at > ? OR (spent_at = ? AND id > ?))");
    expect(args).toEqual(["t", "t", "a", 10]);
  });

  it("keyset cursor for highest uses (amount, id)", () => {
    const cursor = { spentAt: "t", amount: 50, id: "a" };
    const { sql, args } = buildSearchSql({ ...ALL, sort: "highest" }, 10, cursor);
    expect(sql).toContain("(amount < ? OR (amount = ? AND id < ?))");
    expect(args).toEqual([50, 50, "a", 10]);
  });

  it("keyset cursor for lowest mirrors with >", () => {
    const cursor = { spentAt: "t", amount: 50, id: "a" };
    const { sql, args } = buildSearchSql({ ...ALL, sort: "lowest" }, 10, cursor);
    expect(sql).toContain("(amount > ? OR (amount = ? AND id > ?))");
    expect(args).toEqual([50, 50, "a", 10]);
  });

  it("previousMonth rolls the year at January", () => {
    expect(previousMonth({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 });
  });
});

describe("buildSummarySql", () => {
  it("shares the where clause + args across all queries and ignores sort/limit", () => {
    const f: FilterState = { ...ALL, categories: ["Food"], sort: "highest" };
    const s = buildSummarySql(f);
    expect(s.args).toEqual(["Food"]);
    for (const q of [s.totalsSql, s.byCategorySql, s.byPaymentMethodSql, s.dailySql]) {
      expect(q).toContain("deleted_at IS NULL AND category IN (?)");
      expect(q).not.toContain("LIMIT");
    }
    expect(s.byCategorySql).toContain("GROUP BY category");
    expect(s.dailySql).toContain("date(spent_at, '+6 hours') AS day");
  });
});
