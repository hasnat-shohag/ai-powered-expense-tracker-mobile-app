import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount } from "./amount";

describe("parseAmount", () => {
  it("parses plain and grouped numbers", () => {
    expect(parseAmount("320")).toBe(320);
    expect(parseAmount("1820.5")).toBe(1820.5);
  });

  it("strips currency glyphs and separators", () => {
    expect(parseAmount("৳ 1,820")).toBe(1820);
    expect(parseAmount("$40")).toBe(40);
  });

  it("collapses empty/garbage to 0, never NaN", () => {
    expect(parseAmount("")).toBe(0);
    expect(parseAmount("abc")).toBe(0);
    expect(parseAmount("-5")).toBe(5); // '-' stripped → 5, still non-negative
  });
});

describe("formatAmount", () => {
  it("prefixes taka and groups thousands", () => {
    expect(formatAmount(1234.5)).toBe("৳1,234.50");
    expect(formatAmount(1234567.891)).toBe("৳1,234,567.89");
  });

  it("drops .00 for whole values", () => {
    expect(formatAmount(1820)).toBe("৳1,820");
    expect(formatAmount(0)).toBe("৳0");
    expect(formatAmount(99.999)).toBe("৳100");
  });

  it("handles other currencies and negatives", () => {
    expect(formatAmount(40, "USD")).toBe("$40");
    expect(formatAmount(12.3, "jpy")).toBe("JPY 12.30");
    expect(formatAmount(-250.75)).toBe("-৳250.75");
  });

  it("never renders NaN", () => {
    expect(formatAmount(Number.NaN)).toBe("৳0");
  });
});
