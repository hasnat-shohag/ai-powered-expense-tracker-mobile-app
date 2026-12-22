import { describe, expect, it } from "vitest";
import {
  amountText,
  currencyPrefix,
  canSave,
  categoryOptions,
  cleanRow,
  dateLabel,
  dhakaParts,
  draftCurrency,
  draftTotal,
  fromDhakaParts,
  rowErrors,
  saveLabel,
  togglePayment,
} from "./draftModel";

const row = (amount: number, category: string, currency = "BDT") => ({ amount, category, currency });

describe("rowErrors / canSave", () => {
  it("flags zero amount and blank category", () => {
    expect(rowErrors(row(0, " "))).toEqual({ amount: "Enter an amount", category: "Pick a category" });
    expect(rowErrors(row(NaN, "Food")).amount).toBeTruthy();
    expect(rowErrors(row(120, "Food"))).toEqual({});
  });
  it("needs one row and all rows valid", () => {
    expect(canSave([])).toBe(false);
    expect(canSave([row(10, "Food"), row(0, "Food")])).toBe(false);
    expect(canSave([row(10, "Food"), row(5, "Transport")])).toBe(true);
  });
});

describe("total and label", () => {
  it("sums only positive finite amounts", () => {
    expect(draftTotal([row(100, "a"), row(20.5, "b"), row(NaN, "c")])).toBe(120.5);
  });
  it("uses the shared currency or falls back to BDT", () => {
    expect(draftCurrency([row(1, "a", "USD"), row(1, "b", "USD")])).toBe("USD");
    expect(draftCurrency([row(1, "a", "USD"), row(1, "b", "BDT")])).toBe("BDT");
    expect(draftCurrency([])).toBe("BDT");
  });
  it("formats the sticky save label", () => {
    expect(saveLabel([row(1000, "a"), row(240, "b")])).toBe("Save 2 expenses · ৳1,240");
    expect(saveLabel([row(80, "a")])).toBe("Save 1 expense · ৳80");
    expect(saveLabel([])).toBe("Nothing to save");
  });
});

describe("cleanRow / amountText", () => {
  it("trims and caps the note", () => {
    const r = cleanRow({ category: " Food ", note: ` ${"x".repeat(300)} ` });
    expect(r.category).toBe("Food");
    expect(r.note).toHaveLength(280);
  });
  it("shows empty text for zero", () => {
    expect(amountText(0)).toBe("");
    expect(amountText(12.5)).toBe("12.5");
  });
});

describe("Dhaka date helpers", () => {
  it("round-trips Dhaka parts", () => {
    // 23:30 Dhaka on 31 Dec = 17:30 UTC same day.
    const iso = "2026-12-31T17:30:00.000Z";
    expect(dhakaParts(iso)).toEqual({ ymd: "2026-12-31", hm: "23:30" });
    expect(fromDhakaParts("2026-12-31", "23:30")).toBe(iso);
  });
  it("crosses the UTC day boundary", () => {
    expect(fromDhakaParts("2026-01-01", "02:00")).toBe("2025-12-31T20:00:00.000Z");
    expect(fromDhakaParts("2026-01-01", "9:05")).toBe("2026-01-01T03:05:00.000Z");
  });
  it("rejects invalid dates and times", () => {
    expect(fromDhakaParts("2026-02-30", "10:00")).toBeNull();
    expect(fromDhakaParts("2026-1-01", "10:00")).toBeNull();
    expect(fromDhakaParts("2026-01-01", "24:00")).toBeNull();
    expect(fromDhakaParts("2026-01-01", "10:60")).toBeNull();
    expect(fromDhakaParts("", "")).toBeNull();
  });
  it("labels today, yesterday, this year and older", () => {
    const now = new Date("2026-12-22T06:00:00.000Z"); // 12:00 Dhaka
    expect(dateLabel("2026-12-22T08:30:00.000Z", now)).toBe("Today, 14:30");
    expect(dateLabel("2026-12-21T03:05:00.000Z", now)).toBe("Yesterday, 09:05");
    expect(dateLabel("2026-12-03T08:30:00.000Z", now)).toBe("3 Dec, 14:30");
    expect(dateLabel("2025-12-03T08:30:00.000Z", now)).toBe("3 Dec 2025, 14:30");
    // 19:00 UTC on the 21st is 01:00 Dhaka on the 22nd: today.
    expect(dateLabel("2026-12-21T19:00:00.000Z", now)).toBe("Today, 01:00");
  });
});

describe("categoryOptions / togglePayment", () => {
  it("puts canonical first and de-duplicates case-insensitively", () => {
    expect(
      categoryOptions(["Food", "Transport"], ["food", "Bills", ""], ["Snacks", "bills", "undefined"]),
    ).toEqual(["Food", "Transport", "Bills", "Snacks"]);
  });
  it("selects and clears", () => {
    expect(togglePayment(null, "Cash")).toBe("Cash");
    expect(togglePayment("cash", "Cash")).toBeNull();
    expect(togglePayment("Card", "Cash")).toBe("Cash");
  });
});

describe("currencyPrefix", () => {
  it("returns the symbol or code prefix", () => {
    expect(currencyPrefix("BDT")).toBe("৳");
    expect(currencyPrefix("USD")).toBe("$");
    expect(currencyPrefix("AED")).toBe("AED ");
  });
});
