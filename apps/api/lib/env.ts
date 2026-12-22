import { z } from "zod";

/**
 * Backend environment contract. Every third-party secret lives here and nowhere
 * near the mobile app. Validated once at module load so a missing var fails
 * loudly instead of at the first request.
 */
/** Optional var where an empty string (common in dashboards) means unset. */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  // LLM fallback, used only when no admin-managed provider key is active
  // (see lib/settings.ts). All optional: parse/chat return 503
  // llm_not_configured when neither source is set.
  OPENAI_BASE_URL: optional(z.string().url()),
  OPENAI_API_KEY: optional(z.string().min(1)),
  OPENAI_MODEL: optional(z.string().min(1)),
  // base64 of 32 random bytes (`openssl rand -base64 32`). Encrypts provider
  // keys at rest (AES-256-GCM). Only required once an admin stores a key; its
  // length is validated where it is used (lib/secrets.ts).
  SETTINGS_ENCRYPTION_KEY: optional(z.string().min(1)),
  // Clerk backend verification. CLERK_JWT_KEY is the PEM public key used for
  // networkless JWT verification (no per-request JWKS fetch — matters on cold
  // starts); optional so a fetch-based fallback still works without it.
  CLERK_SECRET_KEY: z.string().min(1),
  CLERK_JWT_KEY: z.string().min(1).optional(),
  // Allowlist backstop to the Clerk dashboard restriction: comma-separated
  // Clerk user ids permitted to use the API. Empty/unset = allow any signed-in
  // user (for when sign-up opens later).
  ALLOWED_CLERK_USER_IDS: z.string().optional(),
  // Admins who may change a subscription's plan (model-only billing). Empty =
  // nobody can self-serve a plan change.
  ADMIN_CLERK_USER_IDS: z.string().optional(),
  // Legacy shared secret — no longer honored by requireAuth. Kept optional only
  // as a possible future admin/cron hook; not wired into any endpoint.
  API_BEARER_TOKEN: z.string().min(1).optional(),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_PUBLIC_BASE_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

/** Lazily validate + cache env. Throws with the list of missing/invalid vars. */
export function env(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid backend environment — ${issues}`);
  }
  cached = parsed.data;
  return cached;
}
