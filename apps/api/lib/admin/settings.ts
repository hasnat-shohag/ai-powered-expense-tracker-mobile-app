import { updateAppSettingsSchema, type AppSettingsResponse } from "@expense/shared";
import { getAppSettings, saveAppSettings } from "../settings.js";
import { badRequest, methodNotAllowed, sendJson } from "../http.js";
import { setActiveKey } from "./keys.js";
import type { AdminHandler } from "./types.js";

/**
 * GET /api/admin/settings — current app settings (defaults filled in).
 * PUT /api/admin/settings — upsert any subset of top-level sections. A changed
 *   `llm.keyId` activates that key (null deactivates all); unknown id → 400.
 */
export const settingsHandler: AdminHandler = async (req, res, auth) => {
  if (req.method === "GET") {
    const body: AppSettingsResponse = { settings: await getAppSettings() };
    return sendJson(res, 200, body);
  }

  if (req.method === "PUT") {
    const parsed = updateAppSettingsSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);

    if (parsed.data.llm) {
      const current = await getAppSettings();
      const wanted = parsed.data.llm.keyId;
      if (wanted !== current.llm.keyId && !(await setActiveKey(wanted))) {
        return sendJson(res, 400, { error: "bad request", detail: "unknown keyId" });
      }
    }
    await saveAppSettings(parsed.data, auth.ownerId);
    const body: AppSettingsResponse = { settings: await getAppSettings() };
    return sendJson(res, 200, body);
  }

  return methodNotAllowed(res, ["GET", "PUT"]);
};
