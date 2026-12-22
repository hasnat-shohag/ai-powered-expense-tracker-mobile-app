import {
  adminModelsResponseSchema,
  adminTestResponseSchema,
  adminUserListResponseSchema,
  appSettingsResponseSchema,
  changePlanRequestSchema,
  createProviderKeySchema,
  providerKeyListResponseSchema,
  providerKeyResponseSchema,
  subscriptionResponseSchema,
  updateAppSettingsSchema,
  type AdminTestResponse,
  type AdminUser,
  type AppSettings,
  type CreateProviderKey,
  type LlmPurpose,
  type Plan,
  type ProviderKeyPublic,
  type SubscriptionResponse,
  type UpdateAppSettings,
} from "@expense/shared";
import { describeAdminError, type AdminError } from "../features/admin/adminModel";
import { ApiError, AuthError, apiRequest } from "./client";

/**
 * Typed calls for the in-app admin area (`/api/admin/*`, admin only). Every
 * response is validated with the shared zod schemas. No response ever carries
 * a stored provider key: keys come back as `last4` only.
 */

/** UI wording for any failure from these calls (403 → `forbidden`). */
export function adminError(err: unknown): AdminError {
  if (err instanceof AuthError) return describeAdminError({ status: 401, auth: true });
  if (err instanceof ApiError) return describeAdminError({ status: err.status, body: err.body });
  return describeAdminError({ status: null });
}

export async function getAdminSettings(): Promise<AppSettings> {
  return appSettingsResponseSchema.parse(await apiRequest("GET", "/api/admin/settings")).settings;
}

export async function putAdminSettings(patch: UpdateAppSettings): Promise<AppSettings> {
  const body = updateAppSettingsSchema.parse(patch);
  return appSettingsResponseSchema.parse(await apiRequest("PUT", "/api/admin/settings", body)).settings;
}

export async function listKeys(): Promise<ProviderKeyPublic[]> {
  return providerKeyListResponseSchema.parse(await apiRequest("GET", "/api/admin/keys")).keys;
}

/**
 * Store a new provider key (starts inactive). The key is sent once and never
 * kept: the caller clears its own copy before awaiting this. A local schema
 * failure throws a fixed message so the key can never end up in error text.
 */
export async function createKey(input: CreateProviderKey): Promise<ProviderKeyPublic> {
  const parsed = createProviderKeySchema.safeParse(input);
  if (!parsed.success) throw new Error("Check the label, base URL and key.");
  return providerKeyResponseSchema.parse(await apiRequest("POST", "/api/admin/keys", parsed.data)).key;
}

/** Make a key the only active one, or deactivate it (AI falls back to server env). */
export async function setKeyActive(id: string, active: boolean): Promise<ProviderKeyPublic> {
  const q = `id=${encodeURIComponent(id)}&activate=${active ? "1" : "0"}`;
  return providerKeyResponseSchema.parse(await apiRequest("POST", `/api/admin/keys?${q}`)).key;
}

export async function deleteKey(id: string): Promise<void> {
  await apiRequest("DELETE", `/api/admin/keys?id=${encodeURIComponent(id)}`);
}

/** One tiny completion against the saved config for `purpose`. Always resolves with a result. */
export async function testModel(purpose: LlmPurpose): Promise<AdminTestResponse> {
  return adminTestResponseSchema.parse(await apiRequest("POST", "/api/admin/test", { purpose }));
}

/** Model ids from the active provider's `/models`. */
export async function listModels(): Promise<string[]> {
  return adminModelsResponseSchema.parse(await apiRequest("GET", "/api/admin/test?models=1")).models;
}

export async function listUsers(): Promise<AdminUser[]> {
  return adminUserListResponseSchema.parse(await apiRequest("GET", "/api/admin/users")).users;
}

/** Change another user's plan (admin only). */
export async function changePlan(userId: string, plan: Plan): Promise<SubscriptionResponse> {
  const body = changePlanRequestSchema.parse({ plan, userId });
  return subscriptionResponseSchema.parse(await apiRequest("POST", "/api/subscription", body));
}
