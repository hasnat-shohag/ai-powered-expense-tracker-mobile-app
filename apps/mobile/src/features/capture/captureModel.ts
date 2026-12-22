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

/**
 * Classify a parse failure. Status 0 is the API client's "offline /
 * unconfigured" code; 503 `llm_not_configured` means no provider key or model
 * is set up on the server; everything else shows its message (never
 * "undefined").
 */
export function classifyParseError(status: number | null, message: string | null | undefined): ParseFailure {
  if (status === 0) return { kind: "offline" };
  const m = (message ?? "").trim();
  if (status === 503 && m.includes("llm_not_configured")) {
    return { kind: "notConfigured", message: AI_NOT_SET_UP };
  }
  return { kind: "error", message: m && m !== "undefined" && m !== "null" ? m : "Something went wrong." };
}
