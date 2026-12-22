import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { db as dbSchema } from "@expense/shared";

const { appSettings, providerKeys } = dbSchema;

// Env + a table-routed fake Drizzle client (where/limit/orderBy are ignored:
// each test seeds only the rows the real query would return).
const h = vi.hoisted(() => {
  const tables = new Map<unknown, Record<string, unknown>[]>();
  const state = { selects: 0, fail: false };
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
    select: () => ({
      from: (t: unknown) => {
        state.selects++;
        return thenable(() => {
          if (state.fail) throw new Error('relation "app_settings" does not exist');
          return tables.get(t) ?? [];
        });
      },
    }),
  };
  return { tables, state, env, db };
});

vi.mock("./lib/env.js", () => ({ env: () => h.env }));
vi.mock("./lib/db.js", () => ({ getDb: () => h.db }));

const { getLlmConfig, getAppSettings, clearSettingsCache, DEFAULT_APP_SETTINGS } =
  await import("./lib/settings.js");
const { encryptSecret } = await import("./lib/secrets.js");

beforeEach(() => {
  h.tables.clear();
  h.state.selects = 0;
  h.state.fail = false;
  for (const k of Object.keys(h.env)) delete h.env[k];
  h.env.SETTINGS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  clearSettingsCache();
});

function setEnvLlm() {
  h.env.OPENAI_BASE_URL = "https://env.example.com/v1";
  h.env.OPENAI_API_KEY = "env-key-123456";
  h.env.OPENAI_MODEL = "env-model";
}

describe("getLlmConfig", () => {
  it("falls back to env OPENAI_* when there is no active DB key", async () => {
    setEnvLlm();
    expect(await getLlmConfig("parse")).toEqual({
      baseUrl: "https://env.example.com/v1",
      apiKey: "env-key-123456",
      model: "env-model",
      temperature: 0,
    });
  });

  it("returns null when neither a DB key nor env config exists", async () => {
    expect(await getLlmConfig("parse")).toBeNull();
  });

  it("uses the active DB key (decrypted) and the per-purpose model", async () => {
    setEnvLlm();
    h.tables.set(providerKeys, [
      {
        id: "0190a0a0-0000-7000-8000-000000000001",
        label: "Main",
        baseUrl: "https://db.example.com/v1",
        encryptedKey: encryptSecret("db-key-abcdef"),
        last4: "cdef",
        isActive: true,
        createdAt: new Date(),
      },
    ]);
    h.tables.set(appSettings, [
      {
        key: "llm",
        value: { parseModel: "parse-m", visionModel: "", chatModel: "chat-m", temperature: 0.3 },
      },
    ]);
    expect(await getLlmConfig("parse")).toEqual({
      baseUrl: "https://db.example.com/v1",
      apiKey: "db-key-abcdef",
      model: "parse-m",
      temperature: 0.3,
    });
    // Empty visionModel falls back to env OPENAI_MODEL.
    expect((await getLlmConfig("vision"))?.model).toBe("env-model");
  });

  it("falls back to env after the only active key is removed (cache cleared)", async () => {
    setEnvLlm();
    h.tables.set(providerKeys, [
      {
        id: "0190a0a0-0000-7000-8000-000000000001",
        label: "Main",
        baseUrl: "https://db.example.com/v1",
        encryptedKey: encryptSecret("db-key-abcdef"),
        last4: "cdef",
        isActive: true,
        createdAt: new Date(),
      },
    ]);
    expect((await getLlmConfig("chat"))?.apiKey).toBe("db-key-abcdef");
    h.tables.set(providerKeys, []);
    clearSettingsCache();
    expect((await getLlmConfig("chat"))?.apiKey).toBe("env-key-123456");
  });

  it("returns null for an active key when no model is configured anywhere", async () => {
    h.tables.set(providerKeys, [
      {
        id: "0190a0a0-0000-7000-8000-000000000001",
        label: "Main",
        baseUrl: "https://db.example.com/v1",
        encryptedKey: encryptSecret("db-key-abcdef"),
        last4: "cdef",
        isActive: true,
        createdAt: new Date(),
      },
    ]);
    expect(await getLlmConfig("parse")).toBeNull();
  });

  it("falls back to env when the settings tables are unreachable", async () => {
    setEnvLlm();
    h.state.fail = true;
    expect((await getLlmConfig("parse"))?.apiKey).toBe("env-key-123456");
  });
});

describe("getAppSettings", () => {
  it("returns defaults when no rows exist", async () => {
    expect(await getAppSettings()).toEqual(DEFAULT_APP_SETTINGS);
    expect(DEFAULT_APP_SETTINGS.defaults).toEqual({ currency: "BDT", timezone: "Asia/Dhaka" });
    expect(DEFAULT_APP_SETTINGS.features).toEqual({ voice: true, receipts: true, ask: true });
  });

  it("merges stored sections over the defaults", async () => {
    h.tables.set(appSettings, [
      { key: "categories", value: ["Food", "Transport"] },
      { key: "promptNotes", value: "Rickshaw is Transport." },
    ]);
    const s = await getAppSettings();
    expect(s.categories).toEqual(["Food", "Transport"]);
    expect(s.promptNotes).toBe("Rickshaw is Transport.");
    expect(s.defaults.currency).toBe("BDT");
  });

  it("caches for 60s and reloads after clearSettingsCache", async () => {
    await getAppSettings();
    const after = h.state.selects;
    await getAppSettings();
    await getLlmConfig("parse");
    expect(h.state.selects).toBe(after);
    clearSettingsCache();
    await getAppSettings();
    expect(h.state.selects).toBeGreaterThan(after);
  });
});
