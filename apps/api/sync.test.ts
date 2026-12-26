import { describe, it, expect } from "vitest";
import { toLegacySource, toUpsertValues } from "./api/sync.js";

const base = {
  id: "018f0000-0000-7000-8000-000000000001",
  groupId: "018f0000-0000-7000-8000-000000000099",
  amount: 120,
  currency: "BDT",
  category: "food",
  note: "",
  paymentMethod: null,
  source: "text" as const,
  rawInput: "lunch",
  receiptKey: null,
  spentAt: "2026-09-25T08:00:00.000Z",
  createdAt: "2026-09-25T08:00:00.000Z",
  updatedAt: "2026-09-25T08:00:00.000Z",
  deletedAt: null,
};

describe("toUpsertValues", () => {
  it("legacy op without note: insert note is empty, update leaves note alone", () => {
    const { insert, update } = toUpsertValues({ op: "upsert", expense: base }, "owner", false);
    expect(insert.note).toBe("");
    expect("note" in update).toBe(false);
    expect(insert.ownerId).toBe("owner");
    expect(update.category).toBe("food");
  });

  it("op with note: update carries it", () => {
    const { insert, update } = toUpsertValues(
      { op: "upsert", expense: { ...base, note: "Star cafe" } },
      "owner",
      true,
    );
    expect(insert.note).toBe("Star cafe");
    expect(update.note).toBe("Star cafe");
  });
});

describe("toLegacySource", () => {
  it("sends sms and notification rows to older apps as text", () => {
    expect(toLegacySource({ ...base, source: "sms" }).source).toBe("text");
    expect(toLegacySource({ ...base, source: "notification" }).source).toBe("text");
  });

  it("leaves the sources older apps know untouched", () => {
    const voice = { ...base, source: "voice" as const };
    expect(toLegacySource(voice)).toBe(voice);
  });
});
