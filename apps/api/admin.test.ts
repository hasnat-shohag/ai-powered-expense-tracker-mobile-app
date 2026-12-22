import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomBytes } from "node:crypto";
import { db as dbSchema } from "@expense/shared";

const { providerKeys, users } = dbSchema;

const RAW_KEY = "sk-live-RAWSECRET-9f8e7d6c5b4a";
const KEY_ID = "0190a0a0-0000-7000-8000-000000000001";

// Real requireAdmin/handlers; Clerk, env and the DB are faked. The fake DB is
// table-routed and ignores where/limit/orderBy, so each test seeds only the
// rows the real query would return.
const h = vi.hoisted(() => {
  const tables = new Map<unknown, Record<string, unknown>[]>();
  const inserts: { table: unknown; values: Record<string, unknown> }[] = [];
  const updates: { table: unknown; set: Record<string, unknown> }[] = [];
  const env: Record<string, string | undefined> = {};
  function thenable(resolve: () => unknown): unknown {
    const b: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") {
          return (ok: (v: unknown) => void, err: (e: unknown) => void) =>
            Promise.resolve().then(resolve).then(ok, err);
        }
        return () => b;
      },
    });
    return b;
  }
  const db = {
    select: () => ({ from: (t: unknown) => thenable(() => tables.get(t) ?? []) }),
    insert: (t: unknown) => ({
      values: (v: Record<string, unknown> | Record<string, unknown>[]) => {
        const rows = Array.isArray(v) ? v : [v];
        for (const values of rows) inserts.push({ table: t, values });
        return thenable(() => rows);
      },
    }),
    update: (t: unknown) => ({
      set: (s: Record<string, unknown>) => {
        updates.push({ table: t, set: s });
        return thenable(() => tables.get(t) ?? []);
      },
    }),
    delete: (t: unknown) => thenable(() => tables.get(t) ?? []),
  };
  return { tables, inserts, updates, env, db, verify: vi.fn() };
});

vi.mock("./lib/clerk.js", () => ({ verifySessionToken: h.verify }));
vi.mock("./lib/env.js", () => ({ env: () => h.env }));
vi.mock("./lib/db.js", () => ({ getDb: () => h.db }));

const handler = (await import("./api/admin/[resource].js")).default;
const { encryptSecret, decryptSecret } = await import("./lib/secrets.js");
const { clearSettingsCache } = await import("./lib/settings.js");

function mockRes() {
  const out = { code: 0, body: undefined as unknown };
  const res = {
    setHeader: () => {},
    status(code: number) {
      out.code = code;
      return {
        json: (body: unknown) => (out.body = body),
        end: () => {},
      };
    },
  } as unknown as VercelResponse;
  return { res, out };
}

function call(
  resource: string,
  method: string,
  opts: { token?: string; query?: Record<string, string>; body?: unknown } = {},
) {
  const { res, out } = mockRes();
  const req = {
    method,
    headers: { authorization: `Bearer ${opts.token ?? "admin"}` },
    query: { resource, ...(opts.query ?? {}) },
    body: opts.body,
  } as unknown as VercelRequest;
  return handler(req, res).then(() => out);
}

function keyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: KEY_ID,
    label: "Main",
    baseUrl: "https://llm.example.com/v1",
    encryptedKey: encryptSecret(RAW_KEY),
    last4: RAW_KEY.slice(-4),
    isActive: true,
    createdAt: new Date("2026-12-22T00:00:00Z"),
    ...overrides,
  };
}

beforeEach(() => {
  h.tables.clear();
  h.inserts.length = 0;
  h.updates.length = 0;
  for (const k of Object.keys(h.env)) delete h.env[k];
  h.env.ADMIN_CLERK_USER_IDS = "user_admin";
  h.env.SETTINGS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  h.verify.mockReset();
  h.verify.mockImplementation(async (token: string) => ({
    sub: token === "admin" ? "user_admin" : "user_plain",
  }));
  clearSettingsCache();
});

afterEach(() => vi.unstubAllGlobals());

describe("admin access control", () => {
  const routes: [string, string][] = [
    ["settings", "GET"],
    ["settings", "PUT"],
    ["keys", "GET"],
    ["keys", "POST"],
    ["keys", "DELETE"],
    ["test", "POST"],
    ["test", "GET"],
    ["users", "GET"],
  ];

  it.each(routes)("403s a non-admin on %s %s", async (resource, method) => {
    h.tables.set(providerKeys, [keyRow()]);
    const out = await call(resource, method, {
      token: "plain",
      query: { id: KEY_ID },
      body: { label: "x", baseUrl: "https://a.example.com", apiKey: RAW_KEY },
    });
    expect(out.code).toBe(403);
    expect(out.body).toEqual({ error: "forbidden" });
    expect(JSON.stringify(out.body)).not.toContain(RAW_KEY);
    expect(h.inserts).toHaveLength(0);
    expect(h.updates).toHaveLength(0);
  });

  it("401s without a token", async () => {
    const { res, out } = mockRes();
    await handler(
      { method: "GET", headers: {}, query: { resource: "keys" } } as unknown as VercelRequest,
      res,
    );
    expect(out.code).toBe(401);
  });

  it("404s an unknown resource for an admin", async () => {
    const out = await call("nope", "GET");
    expect(out.code).toBe(404);
  });
});

describe("GET /api/admin/keys", () => {
  it("never exposes the raw or encrypted key; last4 matches", async () => {
    const row = keyRow();
    h.tables.set(providerKeys, [row]);
    const out = await call("keys", "GET");
    expect(out.code).toBe(200);
    const json = JSON.stringify(out.body);
    expect(json).not.toContain(RAW_KEY);
    expect(json).not.toContain(row.encryptedKey);
    expect(json).not.toContain("encrypted_key");
    expect(json).not.toContain("encryptedKey");
    expect(json).not.toContain("apiKey");
    const body = out.body as { keys: Record<string, unknown>[] };
    expect(body.keys).toHaveLength(1);
    expect(Object.keys(body.keys[0]!).sort()).toEqual(
      ["baseUrl", "createdAt", "id", "isActive", "label", "last4"],
    );
    expect(body.keys[0]!.last4).toBe(RAW_KEY.slice(-4));
  });
});

describe("POST /api/admin/keys", () => {
  it("stores the key encrypted and returns only public fields", async () => {
    const out = await call("keys", "POST", {
      body: { label: "Main", baseUrl: "https://llm.example.com/v1", apiKey: RAW_KEY },
    });
    expect(out.code).toBe(201);
    const inserted = h.inserts.find((i) => i.table === providerKeys)!.values;
    expect(inserted.encryptedKey).not.toContain(RAW_KEY);
    expect(decryptSecret(inserted.encryptedKey as string)).toBe(RAW_KEY);
    expect(inserted.last4).toBe(RAW_KEY.slice(-4));
    const json = JSON.stringify(out.body);
    expect(json).not.toContain(RAW_KEY);
    expect(json).not.toContain(inserted.encryptedKey as string);
    expect((out.body as { key: { last4: string } }).key.last4).toBe(RAW_KEY.slice(-4));
  });

  it("400s a too-short key or a bad URL", async () => {
    expect(
      (await call("keys", "POST", {
        body: { label: "x", baseUrl: "https://a.example.com", apiKey: "short" },
      })).code,
    ).toBe(400);
    expect(
      (await call("keys", "POST", {
        body: { label: "x", baseUrl: "not a url", apiKey: RAW_KEY },
      })).code,
    ).toBe(400);
  });

  it("activates a key by id", async () => {
    h.tables.set(providerKeys, [keyRow({ isActive: false })]);
    const out = await call("keys", "POST", { query: { id: KEY_ID, activate: "1" } });
    expect(out.code).toBe(200);
    expect(h.updates.some((u) => u.table === providerKeys)).toBe(true);
    expect(JSON.stringify(out.body)).not.toContain(RAW_KEY);
  });

  it("404s activating an unknown key", async () => {
    const out = await call("keys", "POST", { query: { id: KEY_ID, activate: "1" } });
    expect(out.code).toBe(404);
  });
});

describe("DELETE /api/admin/keys", () => {
  it("deletes by id", async () => {
    h.tables.set(providerKeys, [keyRow()]);
    const out = await call("keys", "DELETE", { query: { id: KEY_ID } });
    expect(out.code).toBe(200);
  });

  it("400s a missing/invalid id", async () => {
    expect((await call("keys", "DELETE", { query: { id: "nope" } })).code).toBe(400);
  });
});

describe("POST /api/admin/test", () => {
  it("reports ok with latency and model", async () => {
    h.tables.set(providerKeys, [keyRow()]);
    h.env.OPENAI_MODEL = "m-1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "ok" } }] }),
        text: async () => "",
      })),
    );
    const out = await call("test", "POST", { body: { purpose: "parse" } });
    expect(out.code).toBe(200);
    const body = out.body as { ok: boolean; latencyMs: number; model: string };
    expect(body.ok).toBe(true);
    expect(body.model).toBe("m-1");
    expect(typeof body.latencyMs).toBe("number");
  });

  it("truncates provider errors and scrubs the key from them", async () => {
    h.tables.set(providerKeys, [keyRow()]);
    h.env.OPENAI_MODEL = "m-1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({}),
        text: async () => `Incorrect API key provided: ${RAW_KEY}. ${"x".repeat(500)}`,
      })),
    );
    const out = await call("test", "POST", { body: { purpose: "chat" } });
    const body = out.body as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(out.body)).not.toContain(RAW_KEY);
  });

  it("reports llm_not_configured when nothing is set up", async () => {
    const out = await call("test", "POST", { body: { purpose: "parse" } });
    expect(out.body).toMatchObject({ ok: false, error: "llm_not_configured" });
  });
});

describe("GET /api/admin/test?models=1", () => {
  it("lists models with an active key and no model configured anywhere", async () => {
    h.tables.set(providerKeys, [keyRow()]);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ id: "model-b" }, { id: "model-a" }] }),
      text: async () => "",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await call("test", "GET", { query: { models: "1" } });
    expect(out.code).toBe(200);
    expect(out.body).toEqual({ models: ["model-a", "model-b"] });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      "https://llm.example.com/v1/models",
    );
    expect(JSON.stringify(out.body)).not.toContain(RAW_KEY);
  });

  it("bounds the models fetch with a 12s timeout and maps a timeout to models_failed", async () => {
    h.tables.set(providerKeys, [keyRow()]);
    const timeouts: number[] = [];
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      timeouts.push(ms);
      return realTimeout(ms);
    });
    const fetchMock = vi.fn(async (_url: string, init: { signal?: AbortSignal }) => {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    vi.stubGlobal("fetch", fetchMock);
    const out = await call("test", "GET", { query: { models: "1" } });
    spy.mockRestore();
    expect(timeouts).toContain(12_000);
    expect(out.code).toBe(502);
    expect(out.body).toMatchObject({ error: "models_failed" });
    expect(JSON.stringify(out.body)).not.toContain(RAW_KEY);
  });

  it("503s when there is no key and no env connection", async () => {
    const out = await call("test", "GET", { query: { models: "1" } });
    expect(out.code).toBe(503);
    expect(out.body).toEqual({ error: "llm_not_configured" });
  });
});

describe("GET /api/admin/settings", () => {
  it("returns defaults when nothing is stored", async () => {
    const out = await call("settings", "GET");
    expect(out.code).toBe(200);
    expect(out.body).toMatchObject({
      settings: { defaults: { currency: "BDT", timezone: "Asia/Dhaka" }, categories: [] },
    });
  });

  it("400s an invalid PUT", async () => {
    const out = await call("settings", "PUT", { body: { promptNotes: "x".repeat(1001) } });
    expect(out.code).toBe(400);
  });

  it("400s an unknown defaults.timezone with the issue path", async () => {
    const out = await call("settings", "PUT", { body: { defaults: { currency: "BDT", timezone: "Asia/Dhakka" } } });
    expect(out.code).toBe(400);
    expect(JSON.stringify(out.body)).toContain('"path":["defaults","timezone"]');
  });

  it("upserts valid sections on PUT", async () => {
    const out = await call("settings", "PUT", { body: { categories: ["Food", "Transport"] } });
    expect(out.code).toBe(200);
    expect(h.inserts.some((i) => i.values.key === "categories")).toBe(true);
  });
});

describe("GET /api/admin/users", () => {
  it("lists users with their plan", async () => {
    h.tables.set(users, [
      {
        id: "user_a",
        email: "a@example.com",
        displayName: "A",
        createdAt: new Date("2026-12-01T00:00:00Z"),
        lastSeenAt: new Date("2026-12-22T00:00:00Z"),
        plan: "pro",
        status: "active",
      },
    ]);
    const out = await call("users", "GET");
    expect(out.code).toBe(200);
    expect(out.body).toMatchObject({ users: [{ id: "user_a", plan: "pro" }] });
  });
});
