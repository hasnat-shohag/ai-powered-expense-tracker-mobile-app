import { z } from "zod";
import {
  adminTestRequestSchema,
  type AdminModelsResponse,
  type AdminTestResponse,
} from "@expense/shared";
import { clearSettingsCache, getLlmConfig, getProviderConnection } from "../settings.js";
import { chatCompletion, redactSecret, type LlmConfig } from "../llm.js";
import { badRequest, methodNotAllowed, sendJson } from "../http.js";
import { queryParam, truncate, type AdminHandler } from "./types.js";

const modelsSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

/** Error text safe for the UI: key scrubbed first, then truncated to 200. */
/** The provider's /models list must answer within this. */
export const MODELS_TIMEOUT_MS = 12_000;

function safeError(err: unknown, conn: { apiKey: string } | null): string {
  const msg = err instanceof Error ? err.message : String(err);
  return truncate(conn ? redactSecret(msg, conn.apiKey) : msg);
}

/**
 * POST /api/admin/test {purpose} — one tiny chat against the resolved config;
 *   `{ ok, latencyMs, model, error? }`. Always 200 so the UI can show the result.
 * GET  /api/admin/test?models=1 — proxies `{baseUrl}/models` for a model picker.
 */
export const testHandler: AdminHandler = async (req, res) => {
  // Read fresh settings: the admin likely just changed them.
  clearSettingsCache();

  if (req.method === "POST") {
    const parsed = adminTestRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) return badRequest(res, parsed.error);

    let config: LlmConfig | null = null;
    try {
      config = await getLlmConfig(parsed.data.purpose);
    } catch (err) {
      const body: AdminTestResponse = { ok: false, latencyMs: 0, model: "", error: safeError(err, null) };
      return sendJson(res, 200, body);
    }
    if (!config) {
      const body: AdminTestResponse = { ok: false, latencyMs: 0, model: "", error: "llm_not_configured" };
      return sendJson(res, 200, body);
    }

    const started = Date.now();
    try {
      await chatCompletion(config, [{ role: "user", content: "Reply with one word: ok" }]);
      const body: AdminTestResponse = { ok: true, latencyMs: Date.now() - started, model: config.model };
      return sendJson(res, 200, body);
    } catch (err) {
      const body: AdminTestResponse = {
        ok: false,
        latencyMs: Date.now() - started,
        model: config.model,
        error: safeError(err, config),
      };
      return sendJson(res, 200, body);
    }
  }

  if (req.method === "GET") {
    if (queryParam(req, "models") !== "1") {
      return sendJson(res, 400, { error: "bad request", detail: "use ?models=1" });
    }
    // No model needed here: the picker is how the admin chooses one.
    const conn = await getProviderConnection();
    if (!conn) return sendJson(res, 503, { error: "llm_not_configured" });
    try {
      // Bounded like an Ask round; a timeout maps to the same safe models_failed.
      const r = await fetch(`${conn.baseUrl.replace(/\/$/, "")}/models`, {
        headers: { authorization: `Bearer ${conn.apiKey}` },
        signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
      const list = modelsSchema.parse(await r.json());
      const body: AdminModelsResponse = { models: list.data.map((m) => m.id).sort() };
      return sendJson(res, 200, body);
    } catch (err) {
      return sendJson(res, 502, { error: "models_failed", detail: safeError(err, conn) });
    }
  }

  return methodNotAllowed(res, ["GET", "POST"]);
};
