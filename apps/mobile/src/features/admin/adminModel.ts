/**
 * Pure helpers for the admin screens: category list edits, key display, form
 * validation and error wording. No react-native import (tested in Node).
 */
import { isValidTimeZone, type AppSettings, type LlmPurpose, type UpdateAppSettings } from "@expense/shared";

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const MAX_CATEGORIES = 30;
export const MAX_CATEGORY_LENGTH = 40;

/** Move the item at `index` one step up (-1) or down (+1). Out of range = same list. */
export function moveItem<T>(list: readonly T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

export function removeAt<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, i) => i !== index);
}

export type AddCategoryResult = { ok: true; list: string[] } | { ok: false; error: string };

/** Append a trimmed category; rejects empty, too long, duplicates (any case) and a full list. */
export function addCategory(list: readonly string[], name: string): AddCategoryResult {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return { ok: false, error: "Type a category name." };
  if (n.length > MAX_CATEGORY_LENGTH) {
    return { ok: false, error: `Keep it under ${MAX_CATEGORY_LENGTH} characters.` };
  }
  if (list.some((c) => c.toLowerCase() === n.toLowerCase())) {
    return { ok: false, error: `${n} is already in the list.` };
  }
  if (list.length >= MAX_CATEGORIES) {
    return { ok: false, error: `Up to ${MAX_CATEGORIES} categories.` };
  }
  return { ok: true, list: [...list, n] };
}

// ---------------------------------------------------------------------------
// Provider keys
// ---------------------------------------------------------------------------

export const BASE_URL_PRESETS = [
  { id: "openai", label: "OpenAI", url: "https://api.openai.com/v1" },
  { id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { id: "groq", label: "Groq", url: "https://api.groq.com/openai/v1" },
] as const;

export type PresetId = (typeof BASE_URL_PRESETS)[number]["id"] | "custom";

/** Which preset a base URL matches (trailing slash ignored), else "custom". */
export function presetFor(baseUrl: string): PresetId {
  const u = baseUrl.trim().replace(/\/+$/, "");
  return BASE_URL_PRESETS.find((p) => p.url === u)?.id ?? "custom";
}

/**
 * Host part of a URL for display ("api.openai.com"). Regex, not `URL`: React
 * Native's URL polyfill does not implement `hostname`. Falls back to the
 * trimmed input when it is not an absolute URL.
 */
export function urlHost(baseUrl: string): string {
  const t = baseUrl.trim();
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(t);
  return m ? m[1]!.toLowerCase() : t;
}

/** "••••abcd". Never more than the stored last four. */
export function maskedKey(last4: string): string {
  return `••••${last4.slice(-4)}`;
}

export type KeyForm = { label: string; baseUrl: string; apiKey: string };
export type KeyFormErrors = Partial<Record<keyof KeyForm, string>>;

/**
 * Validate the add-key form. Error text never contains the key itself.
 * Mirrors createProviderKeySchema: label ≤ 80, absolute https (or local http)
 * base URL, key ≥ 8 characters.
 */
export function validateKeyForm(f: KeyForm): KeyFormErrors {
  const errors: KeyFormErrors = {};
  if (f.label.trim().length > 80) errors.label = "Keep the label under 80 characters.";
  const url = f.baseUrl.trim();
  if (!url) errors.baseUrl = "Enter the provider's base URL.";
  else if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(url)) {
    errors.baseUrl = "Use a full https:// address.";
  }
  if (f.apiKey.trim().length < 8) errors.apiKey = "That key looks too short.";
  return errors;
}

export function hasErrors(e: object): boolean {
  return Object.values(e).some(Boolean);
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

export const PURPOSES: readonly { purpose: LlmPurpose; label: string; hint: string }[] = [
  { purpose: "parse", label: "Parse", hint: "Turns typed and spoken captures into expenses." },
  { purpose: "vision", label: "Receipt", hint: "Reads receipt photos. Needs a vision model." },
  { purpose: "chat", label: "Chat", hint: "Answers questions in Ask." },
];

export const MODEL_FIELD = {
  parse: "parseModel",
  vision: "visionModel",
  chat: "chatModel",
} as const satisfies Record<LlmPurpose, keyof AppSettings["llm"]>;

export type ModelChoice = Record<LlmPurpose, string>;

export function modelsFromSettings(llm: AppSettings["llm"]): ModelChoice {
  return { parse: llm.parseModel, vision: llm.visionModel, chat: llm.chatModel };
}

/** "Server default" for an empty model. */
export function modelLabel(model: string): string {
  return model.trim() || "Server default";
}

/**
 * The full `llm` section for PUT, built over the freshest settings so the
 * active key (`keyId`) is never rolled back by a stale screen.
 */
export function modelsPayload(fresh: AppSettings["llm"], models: ModelChoice): UpdateAppSettings {
  return {
    llm: {
      ...fresh,
      parseModel: models.parse.trim(),
      visionModel: models.vision.trim(),
      chatModel: models.chat.trim(),
    },
  };
}

export const MODEL_LIST_LIMIT = 100;

/** Case-insensitive substring filter, capped so a 300-model list stays light. */
export function filterModels(
  models: readonly string[],
  query: string,
  limit = MODEL_LIST_LIMIT,
): { shown: string[]; total: number } {
  const q = query.trim().toLowerCase();
  const hits = q ? models.filter((m) => m.toLowerCase().includes(q)) : [...models];
  return { shown: hits.slice(0, limit), total: hits.length };
}

export type TestResult = { ok: boolean; latencyMs: number; model: string; error?: string };

/** One line for a test result: "Working · 420 ms · gpt-4o-mini" or the error. */
export function testResultLabel(r: TestResult): string {
  if (r.ok) return [`Working`, `${r.latencyMs} ms`, r.model].filter(Boolean).join(" · ");
  if (r.error === "llm_not_configured") return "Not set up. Add and activate a key, then pick a model.";
  return r.error?.trim() ? r.error.trim() : "The test failed.";
}

// ---------------------------------------------------------------------------
// App settings form
// ---------------------------------------------------------------------------

export const PROMPT_NOTES_MAX = 1000;

export type SettingsForm = {
  categories: string[];
  currency: string;
  timezone: string;
  features: AppSettings["features"];
  promptNotes: string;
};

export type SettingsFormErrors = Partial<Record<"currency" | "timezone" | "promptNotes", string>>;

export function formFromSettings(s: AppSettings): SettingsForm {
  return {
    categories: [...s.categories],
    currency: s.defaults.currency,
    timezone: s.defaults.timezone,
    features: { ...s.features },
    promptNotes: s.promptNotes,
  };
}

const TZ_RE = /^(UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+)$/;

export type SettingsPayloadResult =
  | { ok: true; payload: UpdateAppSettings }
  | { ok: false; errors: SettingsFormErrors };

/**
 * Validate the app settings form and build the PUT body. Leaves `llm` out so
 * saving these never touches models or the active key.
 */
export function settingsPayload(f: SettingsForm): SettingsPayloadResult {
  const currency = f.currency.trim().toUpperCase();
  const timezone = f.timezone.trim();
  const errors: SettingsFormErrors = {};
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = "Use a three-letter code, like BDT.";
  if (!TZ_RE.test(timezone)) errors.timezone = "Use a zone name, like Asia/Dhaka.";
  else if (!isValidTimeZone(timezone)) errors.timezone = UNKNOWN_TZ;
  if (f.promptNotes.length > PROMPT_NOTES_MAX) {
    errors.promptNotes = `Keep notes under ${PROMPT_NOTES_MAX} characters.`;
  }
  if (hasErrors(errors)) return { ok: false, errors };
  return {
    ok: true,
    payload: {
      categories: f.categories.map((c) => c.trim()).filter(Boolean),
      defaults: { currency, timezone },
      features: { ...f.features },
      promptNotes: f.promptNotes.trim(),
    },
  };
}

const UNKNOWN_TZ = "Unknown timezone. Use a zone name, like Asia/Dhaka.";

/**
 * Inline field errors from a rejected PUT: a 400 whose zod issue points at
 * `defaults.timezone` shows under the Timezone field (fixed copy).
 */
export function settingsServerErrors(status: number | null, body: unknown): SettingsFormErrors {
  if (status !== 400) return {};
  const issues = field(body, "issues");
  if (!Array.isArray(issues)) return {};
  const hit = issues.some((i) => {
    const path = field(i, "path");
    return Array.isArray(path) && path[0] === "defaults" && path[1] === "timezone";
  });
  return hit ? { timezone: UNKNOWN_TZ } : {};
}

export function sameForm(a: SettingsForm, b: SettingsForm): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

/** "Seen just now" / "Seen 3 min ago" / "Seen 2 h ago" / "Seen 4 days ago"; null if unparseable. */
export function seenLabel(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const min = Math.floor(Math.max(0, now - t) / 60_000);
  if (min < 1) return "Seen just now";
  if (min < 60) return `Seen ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Seen ${h} h ago`;
  const d = Math.floor(h / 24);
  return `Seen ${d} ${d === 1 ? "day" : "days"} ago`;
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type AdminErrorInput = { status: number | null; body?: unknown; auth?: boolean };
export type AdminError = { forbidden: boolean; message: string };

function field(body: unknown, key: string): unknown {
  return body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
}

/** Calm, specific wording for a failed admin request. */
export function describeAdminError({ status, body, auth }: AdminErrorInput): AdminError {
  if (status === 403) return { forbidden: true, message: "You don't have admin access." };
  const plain = (message: string): AdminError => ({ forbidden: false, message });
  if (auth || status === 401) return plain("Session rejected. Sign out and back in.");
  if (status === 0) return plain("You are offline. Admin needs a connection.");
  const code = field(body, "error");
  if (code === "llm_not_configured") return plain("AI is not set up yet. Add and activate a key first.");
  if (code === "models_failed") return plain("The provider did not return a model list. You can type a model id.");
  if (status === 400) {
    const issue = (field(body, "issues") as unknown[] | undefined)?.[0];
    const path = field(issue, "path");
    const msg = field(issue, "message");
    const where = Array.isArray(path) && path.length ? `${path.join(".")}: ` : "";
    if (typeof msg === "string" && msg) return plain(`Not accepted. ${where}${msg}`);
    const detail = field(body, "detail");
    return plain(typeof detail === "string" && detail ? `Not accepted. ${detail}` : "Not accepted. Check the values.");
  }
  if (status === 404) return plain("That item no longer exists. Refresh and try again.");
  return plain(status ? `Something went wrong (${status}). Try again.` : "Something went wrong. Try again.");
}

// ---------------------------------------------------------------------------
// AI status (Admin home)
// ---------------------------------------------------------------------------

export type AiStatus = { label: string; tone: "positive" | "negative" | "muted"; detail: string };

/**
 * Headline for the AI card. The label says whether AI works, which only a test
 * can tell; the detail says which key it uses (the server's own without one).
 */
export function aiStatus(activeKey: { label: string; baseUrl: string; last4: string } | null, lastTest: TestResult | null): AiStatus {
  if (!activeKey && lastTest?.error === "llm_not_configured") {
    return { label: "Not set up", tone: "negative", detail: "Add a key and activate it to turn on parsing and Ask." };
  }
  let detail = "Using the server's default key";
  if (activeKey) {
    const host = urlHost(activeKey.baseUrl);
    const name = activeKey.label.trim() || host;
    detail = [name, name === host ? null : host, maskedKey(activeKey.last4)].filter(Boolean).join(" · ");
  }
  if (!lastTest) return { label: "Ready", tone: "muted", detail };
  return lastTest.ok
    ? { label: "AI is working", tone: "positive", detail }
    : { label: "Not working", tone: "negative", detail };
}

/** "Passed in 2.0 s" or "Failed". */
export function testSummary(r: TestResult): string {
  return r.ok ? `Passed in ${(r.latencyMs / 1000).toFixed(1)} s` : "Failed";
}

export function keyCountLabel(n: number): string {
  if (n === 0) return "None added";
  return `${n} ${n === 1 ? "key" : "keys"}`;
}
