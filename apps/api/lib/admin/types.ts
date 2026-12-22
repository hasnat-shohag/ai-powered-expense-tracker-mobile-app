import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { AuthContext } from "../auth.js";

/** One admin resource handler. Called only after `requireAdmin` passed. */
export type AdminHandler = (
  req: VercelRequest,
  res: VercelResponse,
  auth: AuthContext,
) => Promise<void>;

/** A single string query param, or "" when absent/repeated. */
export function queryParam(req: VercelRequest, name: string): string {
  const v = req.query?.[name];
  return typeof v === "string" ? v : "";
}

/** Keep provider error text short for the UI. */
export function truncate(text: string, max = 200): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
