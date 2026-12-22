import { describe, it, expect } from "vitest";
import { DEFAULT_FILTERS, activeFilterCount } from "./filters";

describe("activeFilterCount", () => {
  it("is 0 for defaults", () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
  });
  it("ignores period and sort", () => {
    expect(
      activeFilterCount({ ...DEFAULT_FILTERS, period: { kind: "all" }, sort: "highest" }),
    ).toBe(0);
  });
  it("counts categories and search", () => {
    expect(
      activeFilterCount({ ...DEFAULT_FILTERS, categories: ["Food"], search: "x" }),
    ).toBe(2);
  });
  it("counts each of payment, source, min and max once", () => {
    expect(
      activeFilterCount({
        ...DEFAULT_FILTERS,
        paymentMethods: ["cash", "card"],
        sources: ["text"],
        minAmount: 0,
        maxAmount: 500,
      }),
    ).toBe(4);
  });
  it("ignores whitespace-only search", () => {
    expect(activeFilterCount({ ...DEFAULT_FILTERS, search: "  " })).toBe(0);
  });
});
