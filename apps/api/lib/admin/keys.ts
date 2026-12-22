import { desc, eq, or, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { z } from "zod";
import {
  createProviderKeySchema,
  db as dbSchema,
  providerKeyPublicSchema,
  type ProviderKeyListResponse,
  type ProviderKeyPublic,
  type ProviderKeyResponse,
} from "@expense/shared";
import { getDb } from "../db.js";
import { encryptSecret } from "../secrets.js";
import { clearSettingsCache } from "../settings.js";
import { redactSecret } from "../llm.js";
import { badRequest, methodNotAllowed, sendJson } from "../http.js";
import { queryParam, type AdminHandler } from "./types.js";

const { providerKeys } = dbSchema;

/** Columns safe to read back. `encrypted_key` is never selected for a response. */
const publicColumns = {
  id: providerKeys.id,
  label: providerKeys.label,
  baseUrl: providerKeys.baseUrl,
  last4: providerKeys.last4,
  isActive: providerKeys.isActive,
  createdAt: providerKeys.createdAt,
};

/**
 * Explicit field pick + schema parse (which strips unknown keys), so a row that
 * somehow carries `encryptedKey` still cannot leak it.
 */
export function toPublicKey(row: {
  id: string;
  label: string;
  baseUrl: string;
  last4: string;
  isActive: boolean;
  createdAt: Date;
}): ProviderKeyPublic {
  return providerKeyPublicSchema.parse({
    id: row.id,
    label: row.label,
    baseUrl: row.baseUrl,
    last4: row.last4,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  });
}

const idSchema = z.string().uuid();

/**
 * Make `id` the only active key (or deactivate all when null). Returns false
 * when the id does not exist. One UPDATE, so there is never a moment with two
 * active keys.
 */
export async function setActiveKey(id: string | null): Promise<boolean> {
  const db = getDb();
  if (id === null) {
    await db.update(providerKeys).set({ isActive: false }).where(eq(providerKeys.isActive, true));
    clearSettingsCache();
    return true;
  }
  const found = await db
    .select({ id: providerKeys.id })
    .from(providerKeys)
    .where(eq(providerKeys.id, id))
    .limit(1);
  if (!found[0]) return false;
  await db
    .update(providerKeys)
    .set({ isActive: sql`${providerKeys.id} = ${id}` })
    .where(or(eq(providerKeys.isActive, true), eq(providerKeys.id, id)));
  clearSettingsCache();
  return true;
}

/**
 * GET    /api/admin/keys                      list (public fields only)
 * POST   /api/admin/keys {label,baseUrl,apiKey}  create (inactive)
 * POST   /api/admin/keys?id=&activate=1|0     make it the active key / deactivate it
 * DELETE /api/admin/keys?id=                  delete
 */
export const keysHandler: AdminHandler = async (req, res) => {
  const db = getDb();

  if (req.method === "GET") {
    const rows = await db.select(publicColumns).from(providerKeys).orderBy(desc(providerKeys.createdAt));
    const body: ProviderKeyListResponse = { keys: rows.map(toPublicKey) };
    return sendJson(res, 200, body);
  }

  if (req.method === "POST" && queryParam(req, "id")) {
    const id = idSchema.safeParse(queryParam(req, "id"));
    if (!id.success) return badRequest(res, id.error);
    const activate = queryParam(req, "activate");
    if (activate !== "1" && activate !== "0") {
      return sendJson(res, 400, { error: "bad request", detail: "activate must be 1 or 0" });
    }
    if (activate === "1") {
      if (!(await setActiveKey(id.data))) return sendJson(res, 404, { error: "not found" });
    } else {
      await db.update(providerKeys).set({ isActive: false }).where(eq(providerKeys.id, id.data));
      clearSettingsCache();
    }
    const rows = await db.select(publicColumns).from(providerKeys).where(eq(providerKeys.id, id.data)).limit(1);
    if (!rows[0]) return sendJson(res, 404, { error: "not found" });
    const body: ProviderKeyResponse = { key: toPublicKey(rows[0]) };
    return sendJson(res, 200, body);
  }

  if (req.method === "POST") {
    const parsed = createProviderKeySchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const { label, baseUrl, apiKey } = parsed.data;
    try {
      const inserted = await db
        .insert(providerKeys)
        .values({
          id: uuidv7(),
          label,
          baseUrl,
          encryptedKey: encryptSecret(apiKey),
          last4: apiKey.slice(-4),
          isActive: false,
          createdAt: new Date(),
        })
        .returning(publicColumns);
      clearSettingsCache();
      const body: ProviderKeyResponse = { key: toPublicKey(inserted[0]!) };
      return sendJson(res, 201, body);
    } catch (err) {
      // Belt and braces: never echo the submitted key in an error.
      throw new Error(redactSecret((err as Error)?.message ?? String(err), apiKey));
    }
  }

  if (req.method === "DELETE") {
    const id = idSchema.safeParse(queryParam(req, "id"));
    if (!id.success) return badRequest(res, id.error);
    const deleted = await db
      .delete(providerKeys)
      .where(eq(providerKeys.id, id.data))
      .returning({ id: providerKeys.id });
    clearSettingsCache();
    if (!deleted[0]) return sendJson(res, 404, { error: "not found" });
    return sendJson(res, 200, { ok: true });
  }

  return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
};
