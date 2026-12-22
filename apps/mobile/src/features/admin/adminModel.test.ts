import { describe, expect, it } from "vitest";
import type { AppSettings } from "@expense/shared";
import {
  addCategory,
  aiStatus,
  describeAdminError,
  filterModels,
  formFromSettings,
  maskedKey,
  modelLabel,
  modelsPayload,
  moveItem,
  presetFor,
  removeAt,
  seenLabel,
  settingsPayload,
  settingsServerErrors,
  keyCountLabel,
  testResultLabel,
  testSummary,
  urlHost,
  validateKeyForm,
} from "./adminModel";

const settings: AppSettings = {
  llm: {
    keyId: "0193f1d2-7c00-7000-8000-000000000001",
    parseModel: "gpt-4o-mini",
    visionModel: "",
    chatModel: "",
    temperature: 0,
  },
  categories: ["Food", "Transport"],
  defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
  features: { voice: true, receipts: true, ask: false },
  promptNotes: "",
};

describe("category list", () => {
  it("moves up and down and ignores out-of-range moves", () => {
    const l = ["a", "b", "c"];
    expect(moveItem(l, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(l, 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(l, 0, -1)).toEqual(l);
    expect(moveItem(l, 2, 1)).toEqual(l);
    expect(l).toEqual(["a", "b", "c"]); // not mutated
  });

  it("removes by index", () => {
    expect(removeAt(["a", "b", "c"], 1)).toEqual(["a", "c"]);
  });

  it("adds trimmed names and rejects empty, duplicate and overflow", () => {
    expect(addCategory(["Food"], "  Health  care ")).toEqual({ ok: true, list: ["Food", "Health care"] });
    expect(addCategory(["Food"], "   ").ok).toBe(false);
    expect(addCategory(["Food"], "food").ok).toBe(false);
    const full = Array.from({ length: 30 }, (_, i) => `c${i}`);
    expect(addCategory(full, "new").ok).toBe(false);
    expect(addCategory([], "x".repeat(41)).ok).toBe(false);
  });
});

describe("keys", () => {
  it("shows the host of a base URL", () => {
    expect(urlHost("https://api.openai.com/v1")).toBe("api.openai.com");
    expect(urlHost("https://OpenRouter.ai:443/api/v1?x=1")).toBe("openrouter.ai");
    expect(urlHost("http://user@localhost:11434/v1")).toBe("localhost");
    expect(urlHost(" not a url ")).toBe("not a url");
  });

  it("matches presets, ignoring a trailing slash", () => {
    expect(presetFor("https://api.groq.com/openai/v1/")).toBe("groq");
    expect(presetFor("https://example.com/v1")).toBe("custom");
  });

  it("masks to the last four only", () => {
    expect(maskedKey("abcd")).toBe("••••abcd");
    expect(maskedKey("xyzabcd")).toBe("••••abcd");
  });

  it("validates the add-key form without echoing the key", () => {
    const secret = "sk-short";
    expect(validateKeyForm({ label: "", baseUrl: "https://api.openai.com/v1", apiKey: "sk-123456789" })).toEqual({});
    const e = validateKeyForm({ label: "", baseUrl: "ftp://x", apiKey: "abc" });
    expect(e.baseUrl).toBeTruthy();
    expect(e.apiKey).toBeTruthy();
    const e2 = validateKeyForm({ label: "x".repeat(81), baseUrl: "", apiKey: secret });
    expect(JSON.stringify(e2)).not.toContain(secret);
    expect(validateKeyForm({ label: "", baseUrl: "http://localhost:11434/v1", apiKey: "12345678" })).toEqual({});
  });
});

describe("models", () => {
  it("labels an empty model as the server default", () => {
    expect(modelLabel("")).toBe("Server default");
    expect(modelLabel("gpt-4o")).toBe("gpt-4o");
  });

  it("builds the llm section over fresh settings, keeping the active key", () => {
    const fresh = { ...settings.llm, keyId: "0193f1d2-7c00-7000-8000-000000000002" };
    const p = modelsPayload(fresh, { parse: " a ", vision: "", chat: "c" });
    expect(p).toEqual({
      llm: { ...fresh, parseModel: "a", visionModel: "", chatModel: "c" },
    });
  });

  it("filters case-insensitively and caps the list", () => {
    const models = Array.from({ length: 150 }, (_, i) => `model-${i}`).concat(["GPT-4o"]);
    expect(filterModels(models, "gpt").shown).toEqual(["GPT-4o"]);
    const all = filterModels(models, "");
    expect(all.shown).toHaveLength(100);
    expect(all.total).toBe(151);
  });

  it("describes test results", () => {
    expect(testResultLabel({ ok: true, latencyMs: 420, model: "m" })).toBe("Working · 420 ms · m");
    expect(testResultLabel({ ok: false, latencyMs: 0, model: "", error: "llm_not_configured" })).toMatch(/Not set up/);
    expect(testResultLabel({ ok: false, latencyMs: 9, model: "m", error: "HTTP 401" })).toBe("HTTP 401");
    expect(testResultLabel({ ok: false, latencyMs: 9, model: "m" })).toBe("The test failed.");
  });
});

describe("settings form", () => {
  it("round-trips settings into a payload without llm", () => {
    const r = settingsPayload(formFromSettings(settings));
    expect(r).toEqual({
      ok: true,
      payload: {
        categories: ["Food", "Transport"],
        defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
        features: { voice: true, receipts: true, ask: false },
        promptNotes: "",
      },
    });
  });

  it("normalizes currency case and trims notes", () => {
    const f = { ...formFromSettings(settings), currency: " usd ", promptNotes: "  be brief  " };
    const r = settingsPayload(f);
    expect(r.ok && r.payload.defaults?.currency).toBe("USD");
    expect(r.ok && r.payload.promptNotes).toBe("be brief");
  });

  it("returns inline errors for bad values", () => {
    const f = {
      ...formFromSettings(settings),
      currency: "taka",
      timezone: "Dhaka time",
      promptNotes: "x".repeat(1001),
    };
    const r = settingsPayload(f);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(["currency", "promptNotes", "timezone"]);
    }
  });

  it("rejects a well-formed but unknown zone inline", () => {
    const r = settingsPayload({ ...formFromSettings(settings), timezone: "Asia/Dhakka" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.timezone).toBe("Unknown timezone. Use a zone name, like Asia/Dhaka.");
  });

  it("maps a server 400 on defaults.timezone to the inline field error", () => {
    expect(
      settingsServerErrors(400, {
        error: "bad request",
        issues: [{ path: ["defaults", "timezone"], message: "Unknown timezone. Use a zone name, like Asia/Dhaka." }],
      }),
    ).toEqual({ timezone: "Unknown timezone. Use a zone name, like Asia/Dhaka." });
    expect(settingsServerErrors(400, { issues: [{ path: ["promptNotes"], message: "too long" }] })).toEqual({});
    expect(settingsServerErrors(500, null)).toEqual({});
  });

  it("accepts UTC and multi-part zones", () => {
    for (const tz of ["UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+6"]) {
      expect(settingsPayload({ ...formFromSettings(settings), timezone: tz }).ok).toBe(true);
    }
  });
});

describe("users", () => {
  it("labels last seen", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(seenLabel("2026-12-22T11:59:40Z", now)).toBe("Seen just now");
    expect(seenLabel("2026-12-22T11:30:00Z", now)).toBe("Seen 30 min ago");
    expect(seenLabel("2026-12-22T09:00:00Z", now)).toBe("Seen 3 h ago");
    expect(seenLabel("2026-12-21T12:00:00Z", now)).toBe("Seen 1 day ago");
    expect(seenLabel("nope", now)).toBeNull();
  });
});

describe("describeAdminError", () => {
  it("flags 403 as no access", () => {
    expect(describeAdminError({ status: 403, body: { error: "forbidden" } })).toEqual({
      forbidden: true,
      message: "You don't have admin access.",
    });
  });

  it("words offline, auth, not configured and validation errors", () => {
    expect(describeAdminError({ status: 0 }).message).toMatch(/offline/);
    expect(describeAdminError({ status: 401, auth: true }).message).toMatch(/Session/);
    expect(describeAdminError({ status: 503, body: { error: "llm_not_configured" } }).message).toMatch(
      /not set up/,
    );
    expect(
      describeAdminError({
        status: 400,
        body: { error: "bad request", issues: [{ path: ["defaults", "currency"], message: "Required" }] },
      }).message,
    ).toBe("Not accepted. defaults.currency: Required");
    expect(describeAdminError({ status: 500, body: null }).message).toMatch(/500/);
  });
});

describe("aiStatus", () => {
  const key = { label: "Work", baseUrl: "https://api.openai.com/v1", last4: "abcd" };
  const passed = { ok: true, latencyMs: 1996, model: "m" };
  const failed = { ok: false, latencyMs: 9, model: "m", error: "HTTP 401" };
  const unset = { ok: false, latencyMs: 0, model: "", error: "llm_not_configured" };

  it("names the active key, or says the server's default is used", () => {
    expect(aiStatus(key, null).detail).toBe("Work · api.openai.com · ••••abcd");
    expect(aiStatus({ ...key, label: "" }, null).detail).toBe("api.openai.com · ••••abcd");
    expect(aiStatus(null, null).detail).toBe("Using the server's default key");
  });
  it("takes the headline from the last test", () => {
    for (const k of [key, null]) {
      expect(aiStatus(k, null)).toMatchObject({ label: "Ready", tone: "muted" });
      expect(aiStatus(k, passed)).toMatchObject({ label: "AI is working", tone: "positive" });
      expect(aiStatus(k, failed)).toMatchObject({ label: "Not working", tone: "negative" });
    }
    expect(aiStatus(null, unset).label).toBe("Not set up");
  });
});

describe("test and key summaries", () => {
  it("shows the latency in seconds, or the failure", () => {
    expect(testSummary({ ok: true, latencyMs: 1996, model: "m" })).toBe("Passed in 2.0 s");
    expect(testSummary({ ok: false, latencyMs: 9, model: "m" })).toBe("Failed");
  });
  it("counts keys", () => {
    expect([0, 1, 2].map(keyCountLabel)).toEqual(["None added", "1 key", "2 keys"]);
  });
});
