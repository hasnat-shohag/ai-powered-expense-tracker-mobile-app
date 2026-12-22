/**
 * Pure helpers for the Capture screen: voice transcript accumulation, labels
 * and parse-failure classification. Framework-free so Vitest can load it.
 */

/**
 * Continuous recognition fires one final "result" per speech segment. Keep the
 * committed finals so a multi-part utterance ("lunch 320 at Star Kabab cash")
 * is not overwritten by the last segment. Returns the new committed text and
 * what to show (committed + current interim).
 */
export function accumulateTranscript(
  committed: string,
  transcript: string,
  isFinal: boolean,
): { committed: string; shown: string } {
  const said = transcript.trim();
  if (isFinal) {
    const next = committed ? `${committed} ${said}` : said;
    return { committed: next, shown: next };
  }
  return { committed, shown: committed ? `${committed} ${transcript}` : transcript };
}

/** Append a finished transcript to whatever is already typed in the composer. */
export function appendToComposer(prev: string, said: string): string {
  const s = said.trim();
  if (!s) return prev;
  return prev.trim() ? `${prev.trim()} ${s}` : s;
}

export function waitingLabel(n: number): string {
  return `${n} waiting`;
}

export function reviewLabel(n: number): string {
  return `Review ${n}`;
}

export function readingLabel(n: number): string {
  return n === 1 ? "Reading 1 capture…" : `Reading ${n} captures…`;
}

export type ParseFailure =
  | { kind: "offline" }
  | { kind: "notConfigured"; message: string }
  | { kind: "error"; message: string };

export const AI_NOT_SET_UP = "AI is not set up yet. An admin can add a key in Profile → Admin.";

export const PARSE_SESSION = "Session rejected. Sign out and back in.";
export const PARSE_FEATURE_OFF = "That capture type is turned off.";
export const PARSE_UNREADABLE = "That capture couldn't be read. Edit the text and try again.";
export const PARSE_FAILED = "Couldn't read that. Try again or edit the text.";

const errorCode = (body: unknown): unknown =>
  body && typeof body === "object" ? (body as { error?: unknown }).error : undefined;

/**
 * Classify a parse failure by HTTP status and the JSON error body's `error`
 * code. Status 0 is the API client's "offline / unconfigured" code; 503
 * `llm_not_configured` means no provider key or model is set up. Every case
 * maps to fixed calm copy: the server's message/body is never shown.
 */
export function classifyParseError(status: number | null, body: unknown): ParseFailure {
  if (status === 0) return { kind: "offline" };
  const code = errorCode(body);
  if (status === 503 && code === "llm_not_configured") {
    return { kind: "notConfigured", message: AI_NOT_SET_UP };
  }
  if (status === 401) return { kind: "error", message: PARSE_SESSION };
  if (status === 403 && code === "feature_disabled") return { kind: "error", message: PARSE_FEATURE_OFF };
  if (status === 400 || status === 413) return { kind: "error", message: PARSE_UNREADABLE };
  return { kind: "error", message: PARSE_FAILED };
}
