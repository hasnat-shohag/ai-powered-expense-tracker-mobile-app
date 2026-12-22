import { describe, it, expect } from "vitest";
import {
  parseResultSchema,
  syncRequestSchema,
  expenseSchema,
  subscriptionSchema,
  updateProfileRequestSchema,
  changePlanRequestSchema,
  expenseQuerySchema,
  parsedExpenseSchema,
  entitlementsFor,
  PLAN_ENTITLEMENTS,
  meResponseSchema,
  appSettingsSchema,
  updateAppSettingsSchema,
  isValidTimeZone,
  providerKeyPublicSchema,
  createProviderKeySchema,
} from "./src/index.js";

describe("parseResultSchema", () => {
  it("accepts an array of line items and applies defaults", () => {
    const out = parseResultSchema.parse([
      { amount: "12.5", category: "food", spentAt: "2026-09-25T10:00:00Z" },
    ]);
    expect(out[0]!.amount).toBe(12.5);
    expect(out[0]!.currency).toBe("BDT");
    expect(out[0]!.paymentMethod).toBeNull();
  });

  it("rejects a negative amount", () => {
    const r = parseResultSchema.safeParse([
      { amount: -5, category: "food", spentAt: "2026-09-25T10:00:00Z" },
    ]);
    expect(r.success).toBe(false);
  });

  it("rejects a non-ISO spentAt", () => {
    const r = parseResultSchema.safeParse([
      { amount: 5, category: "food", spentAt: "yesterday" },
    ]);
    expect(r.success).toBe(false);
  });
});

describe("syncRequestSchema", () => {
  it("defaults since to null and ops to empty", () => {
    const out = syncRequestSchema.parse({});
    expect(out.since).toBeNull();
    expect(out.ops).toEqual([]);
  });
});

describe("expenseSchema", () => {
  it("round-trips a full row", () => {
    const row = {
      id: "018f0000-0000-7000-8000-000000000000",
      groupId: "018f0000-0000-7000-8000-000000000001",
      amount: 100,
      category: "groceries",
      source: "text",
      spentAt: "2026-09-25T10:00:00Z",
      createdAt: "2026-09-25T10:00:00Z",
      updatedAt: "2026-09-25T10:00:00Z",
    };
    const out = expenseSchema.parse(row);
    expect(out.currency).toBe("BDT");
    expect(out.deletedAt).toBeNull();
    expect(out.receiptKey).toBeNull();
  });
});

describe("note field", () => {
  const base = {
    id: "018f0000-0000-7000-8000-000000000000",
    groupId: "018f0000-0000-7000-8000-000000000001",
    amount: 100,
    category: "groceries",
    source: "text" as const,
    spentAt: "2026-09-25T10:00:00Z",
    createdAt: "2026-09-25T10:00:00Z",
    updatedAt: "2026-09-25T10:00:00Z",
  };

  it("trims note", () => {
    expect(expenseSchema.parse({ ...base, note: " Lunch at Star " }).note).toBe(
      "Lunch at Star",
    );
  });

  it("defaults note to empty string", () => {
    expect(expenseSchema.parse(base).note).toBe("");
  });

  it("strips legacy merchant key", () => {
    expect("merchant" in expenseSchema.parse({ ...base, merchant: "X" })).toBe(false);
  });

  it("parsedExpenseSchema defaults note", () => {
    const out = parsedExpenseSchema.parse({
      amount: 120,
      category: "Food",
      spentAt: "2026-09-25T10:00:00Z",
    });
    expect(out.note).toBe("");
  });
});

describe("account schemas", () => {
  it("subscription applies nullable period + cancel defaults", () => {
    const out = subscriptionSchema.parse({ plan: "free", status: "active" });
    expect(out.currentPeriodStart).toBeNull();
    expect(out.cancelAtPeriodEnd).toBe(false);
  });

  it("updateProfileRequest rejects an empty patch", () => {
    expect(updateProfileRequestSchema.safeParse({}).success).toBe(false);
    expect(updateProfileRequestSchema.safeParse({ timezone: "UTC" }).success).toBe(
      true,
    );
  });

  it("changePlanRequest only accepts known plans", () => {
    expect(changePlanRequestSchema.safeParse({ plan: "pro" }).success).toBe(true);
    expect(changePlanRequestSchema.safeParse({ plan: "team" }).success).toBe(false);
  });

  it("entitlements resolve for every plan", () => {
    for (const plan of ["free", "pro"] as const) {
      expect(entitlementsFor(plan)).toBe(PLAN_ENTITLEMENTS[plan]);
      expect(entitlementsFor(plan).analytics).toBe(true);
    }
  });
});

describe("expenseQuerySchema", () => {
  it("defaults limit and coerces it from a string", () => {
    expect(expenseQuerySchema.parse({}).limit).toBe(50);
    expect(expenseQuerySchema.parse({ limit: "10" }).limit).toBe(10);
  });

  it("rejects an out-of-range limit and a malformed month", () => {
    expect(expenseQuerySchema.safeParse({ limit: "999" }).success).toBe(false);
    expect(expenseQuerySchema.safeParse({ month: "2026-13-01" }).success).toBe(false);
    expect(expenseQuerySchema.safeParse({ month: "2026-10" }).success).toBe(true);
  });
});

describe("admin schemas", () => {
  const me = {
    user: {
      id: "user_1",
      email: "a@example.com",
      createdAt: "2026-12-22T00:00:00Z",
      updatedAt: "2026-12-22T00:00:00Z",
    },
    subscription: { plan: "free", status: "active" },
    entitlements: PLAN_ENTITLEMENTS.free,
  };

  it("meResponse defaults isAdmin to false and keeps a sent value", () => {
    expect(meResponseSchema.parse(me).isAdmin).toBe(false);
    expect(meResponseSchema.parse({ ...me, isAdmin: true }).isAdmin).toBe(true);
  });

  it("providerKeyPublic strips anything secret", () => {
    const out = providerKeyPublicSchema.parse({
      id: "0190a0a0-0000-7000-8000-000000000001",
      label: "Main",
      baseUrl: "https://llm.example.com/v1",
      last4: "abcd",
      isActive: true,
      createdAt: "2026-12-22T00:00:00Z",
      encryptedKey: "v1:a:b:c",
      apiKey: "sk-secret",
    });
    expect(out).not.toHaveProperty("encryptedKey");
    expect(out).not.toHaveProperty("apiKey");
  });

  it("createProviderKey requires a URL and an 8+ char key", () => {
    expect(
      createProviderKeySchema.safeParse({ baseUrl: "https://a.example.com", apiKey: "12345678" })
        .success,
    ).toBe(true);
    expect(
      createProviderKeySchema.safeParse({ baseUrl: "https://a.example.com", apiKey: "1234567" })
        .success,
    ).toBe(false);
    expect(createProviderKeySchema.safeParse({ baseUrl: "nope", apiKey: "12345678" }).success).toBe(
      false,
    );
  });

  it("appSettings caps categories at 30 and promptNotes at 1000", () => {
    const base = {
      llm: { keyId: null, parseModel: "", visionModel: "", chatModel: "" },
      categories: [],
      defaults: {},
      features: { voice: true, receipts: true, ask: true },
    };
    const ok = appSettingsSchema.parse(base);
    expect(ok.llm.temperature).toBe(0);
    expect(ok.defaults).toEqual({ currency: "BDT", timezone: "Asia/Dhaka" });
    expect(ok.promptNotes).toBe("");
    expect(
      appSettingsSchema.safeParse({ ...base, categories: Array.from({ length: 31 }, (_, i) => `c${i}`) })
        .success,
    ).toBe(false);
    expect(appSettingsSchema.safeParse({ ...base, promptNotes: "x".repeat(1001) }).success).toBe(
      false,
    );
  });
});

describe("timezone validation", () => {
  it("isValidTimeZone accepts IANA zones and rejects unknown ones", () => {
    expect(isValidTimeZone("Asia/Dhaka")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("updateAppSettingsSchema rejects an unknown defaults.timezone with a path", () => {
    const r = updateAppSettingsSchema.safeParse({ defaults: { currency: "BDT", timezone: "Asia/Dhakka" } });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.path).toEqual(["defaults", "timezone"]);
    expect(updateAppSettingsSchema.safeParse({ defaults: { currency: "BDT", timezone: "Asia/Dhaka" } }).success).toBe(true);
    expect(updateAppSettingsSchema.safeParse({ promptNotes: "x" }).success).toBe(true);
  });

  it("the read schema stays lenient so a stored value never breaks GET", () => {
    const s = appSettingsSchema.parse({
      llm: { keyId: null, parseModel: "", visionModel: "", chatModel: "" },
      categories: [],
      defaults: { currency: "BDT", timezone: "Legacy/Zone" },
      features: { voice: true, receipts: true, ask: true },
    });
    expect(s.defaults.timezone).toBe("Legacy/Zone");
  });
});
