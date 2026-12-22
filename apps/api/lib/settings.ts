import { desc, eq, sql } from "drizzle-orm";
import {
  appSettingsSchema,
  db as dbSchema,
  type AppSettings,
  type LlmPurpose,
  type UpdateAppSettings,
} from "@expense/shared";
import { env } from "./env.js";
import { getDb } from "./db.js";
import { decryptSecret } from "./secrets.js";
import type { LlmConfig } from "./llm.js";

const { appSettings, providerKeys } = dbSchema;

/**
 * Admin-managed settings store (Postgres `app_settings` + `provider_keys`).
 *
 * - `getAppSettings()` merges stored sections over `DEFAULT_APP_SETTINGS`.
 * - `getLlmConfig(purpose)` resolves the active provider key (decrypted) and
 *   the per-purpose model; with no usable active key (none, or undecryptable)
 *   it falls back to env `OPENAI_*`; with neither it returns null (callers
 *   answer 503 `llm_not_configured`). An empty model falls back to env
 *   `OPENAI_MODEL`.
 * - `getProviderConnection()` is the same key resolution without a model.
 *
 * Both read one in-module snapshot cached for 60s. Every admin write calls
 * `clearSettingsCache()`. Other warm instances pick changes up within 60s.
 */
const TTL_MS = 60_000;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  llm: { keyId: null, parseModel: "", visionModel: "", chatModel: "", temperature: 0 },
  categories: [],
  defaults: { currency: "BDT", timezone: "Asia/Dhaka" },
  features: { voice: true, receipts: true, ask: true },
  promptNotes: "",
};

/** Top-level sections; each is one `app_settings` row keyed by its name. */
export const SETTINGS_SECTIONS = [
  "llm",
  "categories",
  "defaults",
  "features",
  "promptNotes",
] as const;
type Section = (typeof SETTINGS_SECTIONS)[number];

interface ActiveKey {
  id: string;
  baseUrl: string;
  encryptedKey: string;
}

interface Snapshot {
  settings: AppSettings;
  activeKey: ActiveKey | null;
}

let cache: { at: number; snap: Snapshot } | null = null;

export function clearSettingsCache(): void {
  cache = null;
}

async function loadSnapshot(): Promise<Snapshot> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.snap;

  let rows: { key: string; value: unknown }[];
  let keys: ActiveKey[];
  try {
    const db = getDb();
    [rows, keys] = await Promise.all([
      db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings),
      db
        .select({
          id: providerKeys.id,
          baseUrl: providerKeys.baseUrl,
          encryptedKey: providerKeys.encryptedKey,
        })
        .from(providerKeys)
        .where(eq(providerKeys.isActive, true))
        .orderBy(desc(providerKeys.createdAt))
        .limit(1),
    ]);
  } catch (err) {
    // Tables missing (migration not run yet) or DB hiccup: keep parse working
    // on defaults + env. Not cached, so recovery is immediate.
    console.error("[settings] load failed, using defaults:", (err as Error)?.message);
    return { settings: mergeSettings([], null), activeKey: null };
  }

  const activeKey = keys[0] ?? null;
  const snap = { settings: mergeSettings(rows, activeKey), activeKey };
  cache = { at: Date.now(), snap };
  return snap;
}

/** Stored sections over defaults; an invalid stored section is ignored. */
function mergeSettings(
  rows: { key: string; value: unknown }[],
  activeKey: ActiveKey | null,
): AppSettings {
  const out: AppSettings = structuredClone(DEFAULT_APP_SETTINGS);
  const shape = appSettingsSchema.shape;
  for (const row of rows) {
    if (!(SETTINGS_SECTIONS as readonly string[]).includes(row.key)) continue;
    const key = row.key as Section;
    const base = DEFAULT_APP_SETTINGS[key];
    const value =
      base && typeof base === "object" && !Array.isArray(base) && isPlainObject(row.value)
        ? { ...base, ...row.value }
        : row.value;
    const parsed = shape[key].safeParse(value);
    if (parsed.success) {
      (out as Record<Section, unknown>)[key] = parsed.data;
    } else {
      console.error(`[settings] ignoring invalid stored section "${key}"`);
    }
  }
  // provider_keys.is_active is the source of truth for the selected key.
  out.llm.keyId = activeKey?.id ?? null;
  return out;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function getAppSettings(): Promise<AppSettings> {
  return structuredClone((await loadSnapshot()).settings);
}

const MODEL_FIELD = {
  parse: "parseModel",
  vision: "visionModel",
  chat: "chatModel",
} as const satisfies Record<LlmPurpose, keyof AppSettings["llm"]>;

/** Where to reach the LLM provider, without a model. */
export interface ProviderConnection {
  baseUrl: string;
  apiKey: string;
}

/**
 * Active provider key (decrypted), else env OPENAI_BASE_URL + OPENAI_API_KEY,
 * else null. A key that cannot be decrypted (SETTINGS_ENCRYPTION_KEY missing
 * or rotated) is skipped with a log line, so the env fallback still applies.
 */
function resolveConnection(activeKey: ActiveKey | null): ProviderConnection | null {
  if (activeKey) {
    try {
      return { baseUrl: activeKey.baseUrl, apiKey: decryptSecret(activeKey.encryptedKey) };
    } catch {
      // Fixed text on purpose: nothing from the blob or the key is logged.
      console.error(
        "[settings] active provider key could not be decrypted (check SETTINGS_ENCRYPTION_KEY); falling back to env",
      );
    }
  }
  const e = env();
  if (e.OPENAI_BASE_URL && e.OPENAI_API_KEY) {
    return { baseUrl: e.OPENAI_BASE_URL, apiKey: e.OPENAI_API_KEY };
  }
  return null;
}

/** Provider connection without needing a model (used by the model picker). */
export async function getProviderConnection(): Promise<ProviderConnection | null> {
  return resolveConnection((await loadSnapshot()).activeKey);
}

export async function getLlmConfig(purpose: LlmPurpose): Promise<LlmConfig | null> {
  const { settings, activeKey } = await loadSnapshot();
  const model = settings.llm[MODEL_FIELD[purpose]].trim() || env().OPENAI_MODEL || "";
  if (!model) return null;
  const conn = resolveConnection(activeKey);
  if (!conn) return null;
  return { ...conn, model, temperature: settings.llm.temperature };
}

/**
 * Upsert the given sections (admin write). `llm.keyId` is not the source of
 * truth (provider_keys.is_active is); the caller activates the key.
 */
export async function saveAppSettings(patch: UpdateAppSettings, updatedBy: string): Promise<void> {
  const now = new Date();
  const values = SETTINGS_SECTIONS.filter((k) => patch[k] !== undefined).map((key) => ({
    key,
    value: key === "llm" ? { ...patch.llm!, keyId: null } : patch[key],
    updatedAt: now,
    updatedBy,
  }));
  if (values.length > 0) {
    await getDb()
      .insert(appSettings)
      .values(values)
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: sql`excluded.value`,
          updatedAt: sql`excluded.updated_at`,
          updatedBy: sql`excluded.updated_by`,
        },
      });
  }
  clearSettingsCache();
}
