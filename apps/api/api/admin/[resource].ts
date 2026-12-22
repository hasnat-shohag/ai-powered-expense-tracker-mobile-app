import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAdmin } from "../../lib/auth.js";
import { serverError } from "../../lib/http.js";
import { keysHandler } from "../../lib/admin/keys.js";
import { settingsHandler } from "../../lib/admin/settings.js";
import { testHandler } from "../../lib/admin/test.js";
import { usersHandler } from "../../lib/admin/users.js";
import { queryParam, type AdminHandler } from "../../lib/admin/types.js";

/**
 * All admin routes in one serverless function (Vercel Hobby caps a deployment
 * at 12). Public URLs: /api/admin/settings, /api/admin/keys, /api/admin/test,
 * /api/admin/users. The admin check runs before routing, so a non-admin gets
 * 403 `{error:"forbidden"}` for every path, known or not.
 */
const routes = new Map<string, AdminHandler>([
  ["settings", settingsHandler],
  ["keys", keysHandler],
  ["test", testHandler],
  ["users", usersHandler],
]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const route = routes.get(queryParam(req, "resource"));
  if (!route) {
    res.status(404).json({ error: "not found" });
    return;
  }

  try {
    await route(req, res, auth);
  } catch (err) {
    // Handlers never put a raw key in an error (keys.ts scrubs its own).
    serverError(res, "admin failed", err instanceof Error ? err.message : err);
  }
}
