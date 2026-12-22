import {
  parseRequestSchema,
  parseResponseSchema,
  syncRequestSchema,
  syncResponseSchema,
  meResponseSchema,
  subscriptionResponseSchema,
  updateProfileRequestSchema,
  type ParseRequest,
  type ParseResponse,
  type SyncRequest,
  type SyncResponse,
  type MeResponse,
  type SubscriptionResponse,
  type UpdateProfileRequest,
} from "@expense/shared";
import { API_BASE_URL, isApiConfigured } from "../config";
import { getSessionToken } from "../auth/session";

/**
 * A request failed. `status` is the HTTP code (0 = network/offline). `body` is
 * the parsed JSON error body when the server sent one (`{error, detail?,
 * issues?}`), else null.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The bearer token was missing or rejected (401) — re-entry required. */
export class AuthError extends ApiError {
  constructor(message = "Not authorized — check the API token.") {
    super(message, 401);
    this.name = "AuthError";
  }
}

export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Authed JSON request. Throws AuthError on 401 and ApiError otherwise (status
 * 0 = offline/unconfigured). The request body is never put in an error.
 */
export async function apiRequest<T = unknown>(
  method: ApiMethod,
  path: string,
  body?: unknown,
): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiError("Backend URL is not configured.", 0);
  }
  const token = await getSessionToken();
  if (!token) throw new AuthError("Not signed in.");

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // No connectivity / DNS / TLS failure — surfaced as offline.
    throw new ApiError("Network request failed — you may be offline.", 0);
  }

  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    // The body goes in `.body` only: messages never carry server text.
    const detail = await res.text().catch(() => "");
    throw new ApiError(`Request to ${path} failed (${res.status}).`, res.status, parseJson(detail));
  }
  return (await res.json()) as T;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>("POST", path, body);
}

/**
 * GET /api/health — verify the backend URL + bearer token before relying on
 * them. Returns on 200, throws AuthError on 401 and ApiError otherwise (status
 * 0 = offline/unreachable). Used by the connection test (Admin → System).
 */
export async function checkHealth(): Promise<{ ok: boolean; db: string }> {
  if (!isApiConfigured()) {
    throw new ApiError("Backend URL is not configured.", 0);
  }
  const token = await getSessionToken();
  if (!token) throw new AuthError("Not signed in.");

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiError("Network request failed — you may be offline.", 0);
  }

  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    throw new ApiError(`Backend is unhealthy (${res.status}).`, res.status);
  }
  return (await res.json()) as { ok: boolean; db: string };
}

/** POST /api/parse — send pending captures, get grouped draft expenses back. */
export async function parseCaptures(req: ParseRequest): Promise<ParseResponse> {
  const body = parseRequestSchema.parse(req);
  const json = await post<unknown>("/api/parse", body);
  return parseResponseSchema.parse(json);
}

/** POST /api/sync — push queued ops and pull rows changed since the cursor. */
export async function syncWithServer(req: SyncRequest): Promise<SyncResponse> {
  const body = syncRequestSchema.parse(req);
  const json = await post<unknown>("/api/sync", body);
  return syncResponseSchema.parse(json);
}

/** GET /api/me — the signed-in user's profile, subscription, entitlements, and isAdmin. */
export async function getMe(): Promise<MeResponse> {
  return meResponseSchema.parse(await apiRequest<unknown>("GET", "/api/me"));
}

/** PATCH /api/me — update the editable profile fields (displayName, timezone). */
export async function patchMe(body: UpdateProfileRequest): Promise<MeResponse> {
  const payload = updateProfileRequestSchema.parse(body);
  return meResponseSchema.parse(
    await apiRequest<unknown>("PATCH", "/api/me", payload),
  );
}

/** GET /api/subscription — current subscription + entitlements. */
export async function getSubscription(): Promise<SubscriptionResponse> {
  return subscriptionResponseSchema.parse(
    await apiRequest<unknown>("GET", "/api/subscription"),
  );
}
