import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const h = vi.hoisted(() => {
  const state = { usage: {} as unknown, updates: 0 };
  // Fake DB layer for the atomic usage UPDATE: applies the same rule the SQL
  // does (increment while under the limit, reset on a new Dhaka day).
  const updateChain: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") {
        return async (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
          try {
            const { nextAskUsage, dhakaDay, ASK_DAILY_LIMIT } = await import("./lib/askUsage.js");
            state.updates++;
            const r = nextAskUsage(state.usage, dhakaDay(), ASK_DAILY_LIMIT);
            if (r.allowed) state.usage = r.usage;
            resolve(r.allowed ? [{ usage: r.usage }] : []);
          } catch (e) {
            reject(e);
          }
        };
      }
      return () => updateChain;
    },
    apply() {
      return updateChain;
    },
  });
  return {
    state,
    db: { update: () => updateChain },
    requireAuth: vi.fn(),
    ensureUser: vi.fn(),
    getAppSettings: vi.fn(),
    getLlmConfig: vi.fn(),
    runChatAgent: vi.fn(),
  };
});

vi.mock("./lib/auth.js", () => ({ requireAuth: h.requireAuth }));
vi.mock("./lib/db.js", () => ({ getDb: () => h.db }));
vi.mock("./lib/settings.js", () => ({
  getAppSettings: h.getAppSettings,
  getLlmConfig: h.getLlmConfig,
}));
vi.mock("./lib/users.js", () => ({ ensureUser: h.ensureUser }));
vi.mock("./lib/chatAgent.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/chatAgent.js")>()),
  runChatAgent: h.runChatAgent,
}));

const handler = (await import("./api/chat.js")).default;
const { nextAskUsage, dhakaDay } = await import("./lib/askUsage.js");
const { LlmCallError } = await import("./lib/chatAgent.js");

const CONFIG = { baseUrl: "https://llm.test/v1", apiKey: "sk-secret-key-123", model: "m", temperature: 0 };
const settings = (ask = true) => ({
  defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
  features: { voice: true, receipts: true, ask },
});
const goodBody = {
  messages: [{ role: "user", content: "How much this month?" }],
  range: { from: "2026-12-01T00:00:00+06:00", to: "2027-01-01T00:00:00+06:00" },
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

async function post(body: unknown, method = "POST") {
  const { res, out } = mockRes();
  await handler({ method, body, headers: {} } as unknown as VercelRequest, res);
  return out;
}

beforeEach(() => {
  h.state.usage = {};
  h.state.updates = 0;
  for (const f of [h.requireAuth, h.ensureUser, h.getAppSettings, h.getLlmConfig, h.runChatAgent]) {
    f.mockReset();
  }
  h.requireAuth.mockResolvedValue({ ownerId: "user_abc", claims: { sub: "user_abc" } });
  h.ensureUser.mockImplementation(async () => ({ user: { id: "user_abc", usage: h.state.usage } }));
  h.getAppSettings.mockResolvedValue(settings());
  h.getLlmConfig.mockResolvedValue(CONFIG);
  h.runChatAgent.mockResolvedValue({ reply: "You spent 0 BDT.", blocks: [] });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("nextAskUsage (pure)", () => {
  it("allows the first call of a day and starts the count at 1", () => {
    expect(nextAskUsage({}, "2026-12-22", 30)).toEqual({
      allowed: true,
      usage: { askDay: "2026-12-22", askCount: 1 },
    });
  });

  it("refuses the 31st call on the same Dhaka day", () => {
    let usage: unknown = {};
    for (let i = 0; i < 30; i++) {
      const r = nextAskUsage(usage, "2026-12-22", 30);
      expect(r.allowed).toBe(true);
      usage = r.usage;
    }
    const r31 = nextAskUsage(usage, "2026-12-22", 30);
    expect(r31.allowed).toBe(false);
    expect(r31.usage).toEqual({ askDay: "2026-12-22", askCount: 30 });
  });

  it("resets the count on the next day", () => {
    const r = nextAskUsage({ askDay: "2026-12-22", askCount: 30 }, "2026-12-23", 30);
    expect(r).toEqual({ allowed: true, usage: { askDay: "2026-12-23", askCount: 1 } });
  });

  it("keeps unrelated usage keys and tolerates junk", () => {
    expect(nextAskUsage({ other: 1 }, "2026-12-22", 30).usage).toEqual({
      other: 1,
      askDay: "2026-12-22",
      askCount: 1,
    });
    expect(nextAskUsage(null, "2026-12-22", 30).allowed).toBe(true);
    expect(nextAskUsage({ askDay: "2026-12-22", askCount: "x" }, "2026-12-22", 30).usage).toMatchObject({
      askCount: 1,
    });
  });
});

describe("dhakaDay", () => {
  it("is the calendar day at UTC+6", () => {
    expect(dhakaDay(Date.parse("2026-12-22T17:59:59Z"))).toBe("2026-12-22");
    expect(dhakaDay(Date.parse("2026-12-22T18:00:00Z"))).toBe("2026-12-23");
  });
});

describe("POST /api/chat", () => {
  it("200s with the agent's reply and passes owner, tz and range to the agent", async () => {
    const out = await post(goodBody);
    expect(out.code).toBe(200);
    expect(out.body).toEqual({ reply: "You spent 0 BDT.", blocks: [] });
    const ctx = h.runChatAgent.mock.calls[0]![0];
    expect(ctx).toMatchObject({ ownerId: "user_abc", tz: "Asia/Dhaka", messages: goodBody.messages });
    expect(ctx.range.from.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    expect(h.getLlmConfig).toHaveBeenCalledWith("chat");
  });

  it("405s a non-POST", async () => {
    expect((await post(undefined, "GET")).code).toBe(405);
  });

  it("400s an invalid body", async () => {
    const out = await post({ messages: [], range: goodBody.range });
    expect(out.code).toBe(400);
  });

  it("400s bad_range when from >= to or the span is over 400 days", async () => {
    const same = await post({ ...goodBody, range: { from: goodBody.range.to, to: goodBody.range.from } });
    expect(same).toMatchObject({ code: 400, body: { error: "bad_range" } });
    const long = await post({
      ...goodBody,
      range: { from: "2025-01-01T00:00:00Z", to: "2026-03-01T00:00:00Z" },
    });
    expect(long).toMatchObject({ code: 400, body: { error: "bad_range" } });
    expect(h.runChatAgent).not.toHaveBeenCalled();
  });

  it("403s ask_disabled when the feature is off", async () => {
    h.getAppSettings.mockResolvedValue(settings(false));
    expect(await post(goodBody)).toMatchObject({ code: 403, body: { error: "ask_disabled" } });
  });

  it("503s llm_not_configured with no chat config", async () => {
    h.getLlmConfig.mockResolvedValue(null);
    expect(await post(goodBody)).toMatchObject({ code: 503, body: { error: "llm_not_configured" } });
    expect(h.state.updates).toBe(0);
  });

  it("429s the 31st call on the same Dhaka day, then succeeds the next day", async () => {
    vi.setSystemTime(new Date("2026-12-22T17:00:00Z")); // 23:00 Dhaka
    for (let i = 0; i < 30; i++) expect((await post(goodBody)).code).toBe(200);
    const blocked = await post(goodBody);
    expect(blocked).toMatchObject({ code: 429, body: { error: "ask_limit" } });
    expect(h.runChatAgent).toHaveBeenCalledTimes(30);

    vi.setSystemTime(new Date("2026-12-22T18:30:00Z")); // 00:30 Dhaka, next day
    expect((await post(goodBody)).code).toBe(200);
    expect(h.state.usage).toEqual({ askDay: "2026-12-23", askCount: 1 });
  });

  it("429s when the atomic UPDATE loses a race even though the read looked fine", async () => {
    // Read says 29 (allowed), but the row is already at 30 when the UPDATE runs.
    h.ensureUser.mockResolvedValue({ user: { usage: { askDay: "2026-12-22", askCount: 29 } } });
    h.state.usage = { askDay: dhakaDay(), askCount: 30 };
    expect(await post(goodBody)).toMatchObject({ code: 429, body: { error: "ask_limit" } });
    expect(h.runChatAgent).not.toHaveBeenCalled();
  });

  it("counts the request before calling the LLM, and 502s llm_failed without key material", async () => {
    h.runChatAgent.mockRejectedValue(new LlmCallError(new Error(`LLM HTTP 401: bad ${CONFIG.apiKey}`)));
    const out = await post(goodBody);
    expect(out).toMatchObject({ code: 502, body: { error: "llm_failed" } });
    expect(JSON.stringify(out.body)).not.toContain(CONFIG.apiKey);
    expect(h.state.usage).toEqual({ askDay: "2026-12-22", askCount: 1 });
  });

  it("500s chat_failed with no detail on a non-LLM error", async () => {
    h.runChatAgent.mockRejectedValue(new Error("db down"));
    const out = await post(goodBody);
    expect(out).toEqual({ code: 500, body: { error: "chat_failed" } });
  });
});
