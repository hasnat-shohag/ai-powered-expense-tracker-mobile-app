import { describe, it, expect, vi, beforeEach } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const h = vi.hoisted(() => ({
  getLlmConfig: vi.fn(),
  getAppSettings: vi.fn(),
  parseExpenses: vi.fn(),
}));

vi.mock("./lib/auth.js", () => ({
  requireAuth: vi.fn(async () => ({ ownerId: "u", claims: { sub: "u" } })),
}));
vi.mock("./lib/settings.js", () => ({
  getLlmConfig: h.getLlmConfig,
  getAppSettings: h.getAppSettings,
}));
vi.mock("./lib/llm.js", async (orig) => ({
  ...(await orig<typeof import("./lib/llm.js")>()),
  parseExpenses: h.parseExpenses,
}));
vi.mock("./lib/r2.js", () => ({ uploadReceipt: vi.fn(async () => "receipts/x.jpg") }));

const handler = (await import("./api/parse.js")).default;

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

const settings = {
  llm: { keyId: null, parseModel: "", visionModel: "", chatModel: "", temperature: 0 },
  categories: ["Food", "Transport"],
  defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
  features: { voice: true, receipts: true, ask: true },
  promptNotes: "Rickshaw is Transport.",
};

const req = {
  method: "POST",
  body: { captures: [{ clientId: "c1", source: "text", text: "lunch 250" }] },
} as unknown as VercelRequest;

beforeEach(() => {
  h.getLlmConfig.mockReset();
  h.getAppSettings.mockReset();
  h.parseExpenses.mockReset();
  h.getAppSettings.mockResolvedValue(settings);
});

describe("POST /api/parse", () => {
  it("returns 503 llm_not_configured when getLlmConfig is null", async () => {
    h.getLlmConfig.mockResolvedValue(null);
    const { res, out } = mockRes();
    await handler(req, res);
    expect(out.code).toBe(503);
    expect(out.body).toEqual({ error: "llm_not_configured" });
    expect(h.parseExpenses).not.toHaveBeenCalled();
  });

  it("passes the config, categories and prompt notes to the parser", async () => {
    const config = { baseUrl: "https://x/v1", apiKey: "k", model: "m", temperature: 0 };
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockResolvedValue([
      { amount: 250, currency: "BDT", category: "Food", note: "Lunch", paymentMethod: null, spentAt: "2026-12-22T06:00:00Z" },
    ]);
    const { res, out } = mockRes();
    await handler(req, res);
    expect(out.code).toBe(200);
    expect(h.getLlmConfig).toHaveBeenCalledWith("parse");
    const [cfg, input] = h.parseExpenses.mock.calls[0]!;
    expect(cfg).toBe(config);
    expect(input.categories).toEqual(["Food", "Transport"]);
    expect(input.promptNotes).toBe("Rickshaw is Transport.");
    expect(input.tz).toBe("Asia/Dhaka");
  });

  it("uses the vision config for image captures", async () => {
    h.getLlmConfig.mockResolvedValue(null);
    const { res, out } = mockRes();
    await handler(
      {
        method: "POST",
        body: { captures: [{ clientId: "c1", source: "image", imageBase64: "AAAA" }] },
      } as unknown as VercelRequest,
      res,
    );
    expect(h.getLlmConfig).toHaveBeenCalledWith("vision");
    expect(out.code).toBe(503);
  });

  const item = { amount: 250, currency: "BDT", category: "Food", note: "Lunch", paymentMethod: null, spentAt: "2026-12-22T06:00:00Z" };
  const config = { baseUrl: "https://x/v1", apiKey: "k", model: "m", temperature: 0 };
  const two = (extra: Record<string, unknown> = {}) =>
    ({
      method: "POST",
      body: {
        captures: [
          { clientId: "c1", source: "text", text: "lunch 250" },
          { clientId: "c2", source: "text", text: "tea 20" },
        ],
        ...extra,
      },
    }) as unknown as VercelRequest;

  it("rejects image captures with 403 feature_disabled when receipts are off", async () => {
    h.getAppSettings.mockResolvedValue({ ...settings, features: { ...settings.features, receipts: false } });
    h.getLlmConfig.mockResolvedValue(config);
    const { res, out } = mockRes();
    await handler(
      { method: "POST", body: { captures: [{ clientId: "c1", source: "image", imageBase64: "AAAA" }] } } as unknown as VercelRequest,
      res,
    );
    expect(out.code).toBe(403);
    expect(out.body).toEqual({ error: "feature_disabled" });
    expect(h.parseExpenses).not.toHaveBeenCalled();
  });

  it("rejects voice captures with 403 feature_disabled when voice is off", async () => {
    h.getAppSettings.mockResolvedValue({ ...settings, features: { ...settings.features, voice: false } });
    h.getLlmConfig.mockResolvedValue(config);
    const { res, out } = mockRes();
    await handler(
      { method: "POST", body: { captures: [{ clientId: "c1", source: "voice", text: "tea 20" }] } } as unknown as VercelRequest,
      res,
    );
    expect(out.code).toBe(403);
    expect(out.body).toEqual({ error: "feature_disabled" });
  });

  it("allows text captures when voice and receipts are off", async () => {
    h.getAppSettings.mockResolvedValue({ ...settings, features: { voice: false, receipts: false, ask: true } });
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockResolvedValue([item]);
    const { res, out } = mockRes();
    await handler(req, res);
    expect(out.code).toBe(200);
  });

  it("passes one shared request deadline (<= 55s from the start) to every capture", async () => {
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockResolvedValue([item]);
    const before = Date.now();
    const { res, out } = mockRes();
    await handler(two(), res);
    const after = Date.now();
    expect(out.code).toBe(200);
    const d1 = h.parseExpenses.mock.calls[0]![2].deadlineAt as number;
    const d2 = h.parseExpenses.mock.calls[1]![2].deadlineAt as number;
    expect(d1).toBe(d2);
    // Set once at the handler's start: start + 55s, start within [before, after].
    expect(d1).toBeGreaterThanOrEqual(before + 55_000);
    expect(d1).toBeLessThanOrEqual(after + 55_000);
  });

  it("with allowPartial, a capture that runs out of time fails alone", async () => {
    const { LlmTimeoutError } = await import("./lib/llm.js");
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockResolvedValueOnce([item]).mockRejectedValueOnce(new LlmTimeoutError());
    const { res, out } = mockRes();
    await handler(two({ allowPartial: true }), res);
    expect(out.code).toBe(200);
    const groups = (out.body as { groups: { clientId: string; expenses: unknown[]; error?: string }[] }).groups;
    expect(groups[0]).toMatchObject({ clientId: "c1" });
    expect(groups[0]!.expenses).toHaveLength(1);
    expect(groups[0]).not.toHaveProperty("error");
    expect(groups[1]).toMatchObject({ clientId: "c2", expenses: [], error: "timeout" });
  });

  it("without allowPartial (older apps), any failed capture fails the request", async () => {
    const { LlmTimeoutError } = await import("./lib/llm.js");
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockResolvedValueOnce([item]).mockRejectedValueOnce(new LlmTimeoutError());
    const { res, out } = mockRes();
    await handler(two(), res);
    expect(out.code).toBe(504);
    expect(out.body).toEqual({ error: "parse_timeout" });
  });

  it("fails the request when every capture failed, even with allowPartial", async () => {
    h.getLlmConfig.mockResolvedValue(config);
    h.parseExpenses.mockRejectedValue(new Error("LLM parse failed after retry: bad"));
    const { res, out } = mockRes();
    await handler(two({ allowPartial: true }), res);
    expect(out.code).toBe(502);
    expect((out.body as { error: string }).error).toBe("parse failed");
  });
});

