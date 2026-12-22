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
vi.mock("./lib/llm.js", () => ({ parseExpenses: h.parseExpenses }));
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
});
