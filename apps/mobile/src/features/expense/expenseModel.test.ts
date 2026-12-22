import { describe, expect, it } from "vitest";
import { detailDate, editErrors, sourceLabel } from "./expenseModel";

describe("detailDate", () => {
  it("formats Dhaka weekday, day, month and 12h time", () => {
    // 2026-12-21 09:45 UTC = 15:45 Dhaka (Monday)
    expect(detailDate("2026-12-21T09:45:00.000Z")).toBe("Mon, 21 Dec · 3:45 PM");
  });
  it("rolls into the next Dhaka day after 18:00 UTC", () => {
    expect(detailDate("2026-12-21T18:30:00.000Z")).toBe("Tue, 22 Dec · 12:30 AM");
  });
});

describe("sourceLabel", () => {
  it("maps sources", () => {
    expect(sourceLabel("text")).toBe("Typed");
    expect(sourceLabel("voice")).toBe("Voice");
    expect(sourceLabel("image")).toBe("Receipt");
  });
});

describe("editErrors", () => {
  it("flags zero amount and blank category", () => {
    expect(editErrors({ amount: 0, category: " " })).toEqual({
      amount: "Enter an amount",
      category: "Pick a category",
    });
    expect(editErrors({ amount: 5, category: "Food" })).toEqual({});
  });
});
