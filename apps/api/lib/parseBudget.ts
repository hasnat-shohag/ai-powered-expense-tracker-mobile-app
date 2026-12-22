/**
 * Time budget for POST /api/parse. The function's maxDuration is 60s
 * (vercel.json); one request deadline is shared by every capture and every
 * attempt, so a slow batch fails capture by capture instead of the whole
 * function being killed mid-response.
 */

/** Whole-request budget, measured from the handler's start. */
export const PARSE_REQUEST_BUDGET_MS = 55_000;
/** Longest single provider call (vision receipts are slow). */
export const PARSE_TIMEOUT_MS = 50_000;
/** Don't start a provider call (or upload) with less than this left. */
export const MIN_ATTEMPT_MS = 5_000;

/**
 * Timeout for the next attempt: what is left before `deadlineAt`, capped at
 * PARSE_TIMEOUT_MS. Null when less than MIN_ATTEMPT_MS remains.
 */
export function attemptTimeout(deadlineAt: number, now: number): number | null {
  const remaining = deadlineAt - now;
  if (remaining < MIN_ATTEMPT_MS) return null;
  return Math.min(PARSE_TIMEOUT_MS, remaining);
}
