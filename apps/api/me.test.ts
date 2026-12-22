import { describe, it, expect, beforeEach, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const h = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  isAdmin: vi.fn(),
  ensureUser: vi.fn(),
  getAppSettings: vi.fn(),
}));

vi.mock("./lib/auth.js", () => ({ requireAuth: h.requireAuth, isAdmin: h.isAdmin }));
vi.mock("./lib/db.js", () => ({ getDb: () => ({}) }));
vi.mock("./lib/settings.js", () => ({ getAppSettings: h.getAppSettings }));
vi.mock("./lib/users.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/users.js")>()),
  ensureUser: h.ensureUser,
}));

const handler = (await import("./api/me.js")).default;
const { meResponseSchema } = await import("@expense/shared");

const now = new Date("2026-12-22T00:00:00Z");
const bundle = {
  user: {
    id: "u",
    email: "u@example.com",
    displayName: "U",
    imageUrl: null,
    timezone: "Asia/Dhaka",
    createdAt: now,
    updatedAt: now,
    lastSeenAt: now,
  },
  subscription: {
    id: "sub_1",
    userId: "u",
    plan: "free",
    status: "active",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    createdAt: now,
    updatedAt: now,
  },
};

function mockRes() {
  const out = { code: 0, body: undefined as unknown };
  const res = {
    setHeader: () => {},
    status(code: number) {
      out.code = code;
      return { json: (body: unknown) => (out.body = body) };
    },
  } as unknown as VercelResponse;
  return { res, out };
}

beforeEach(() => {
  h.requireAuth.mockResolvedValue({ ownerId: "u", claims: { sub: "u" } });
  h.isAdmin.mockReturnValue(false);
  h.ensureUser.mockResolvedValue(bundle);
  h.getAppSettings.mockResolvedValue({
    llm: { keyId: null, parseModel: "", visionModel: "", chatModel: "", temperature: 0 },
    categories: ["Food", "Transport"],
    defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
    features: { voice: true, receipts: false, ask: true },
    promptNotes: "secret-ish admin notes",
  });
});

describe("GET /api/me", () => {
  it("includes the admin categories and feature switches for a non-admin", async () => {
    const { res, out } = mockRes();
    await handler({ method: "GET" } as unknown as VercelRequest, res);
    expect(out.code).toBe(200);
    const body = meResponseSchema.parse(out.body);
    expect(body.isAdmin).toBe(false);
    expect(body.categories).toEqual(["Food", "Transport"]);
    expect(body.features).toEqual({ voice: true, receipts: false, ask: true });
  });

  it("exposes only categories and features, never llm or prompt notes", async () => {
    const { res, out } = mockRes();
    await handler({ method: "GET" } as unknown as VercelRequest, res);
    const raw = JSON.stringify(out.body);
    expect(raw).not.toContain("llm");
    expect(raw).not.toContain("promptNotes");
    expect(raw).not.toContain("secret-ish");
  });
});

describe("meResponseSchema", () => {
  it("defaults categories and features for an older server", () => {
    const body = meResponseSchema.parse({
      user: {
        id: "u",
        email: "u@example.com",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
      subscription: { plan: "free", status: "active" },
      entitlements: { maxExpensesPerMonth: null, voiceCapture: true, receiptImage: true, analytics: true },
    });
    expect(body.categories).toEqual([]);
    expect(body.features).toEqual({ voice: true, receipts: true, ask: true });
  });
});
