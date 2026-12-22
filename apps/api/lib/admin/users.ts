import { desc, eq } from "drizzle-orm";
import { db as dbSchema, type AdminUserListResponse } from "@expense/shared";
import { getDb } from "../db.js";
import { isAdmin } from "../auth.js";
import { methodNotAllowed, sendJson } from "../http.js";
import type { AdminHandler } from "./types.js";

const { users, subscriptions } = dbSchema;

/**
 * GET /api/admin/users — users with their plan, most recently seen first.
 * Plan changes go through the existing POST /api/subscription {plan, userId}.
 */
export const usersHandler: AdminHandler = async (req, res) => {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

  const rows = await getDb()
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      createdAt: users.createdAt,
      lastSeenAt: users.lastSeenAt,
      plan: subscriptions.plan,
      status: subscriptions.status,
    })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .orderBy(desc(users.lastSeenAt))
    .limit(500);

  const body: AdminUserListResponse = {
    users: rows.map((r) => ({
      id: r.id,
      email: r.email,
      displayName: r.displayName,
      plan: r.plan ?? "free",
      status: r.status ?? "active",
      isAdmin: isAdmin(r.id),
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
    })),
  };
  return sendJson(res, 200, body);
};
