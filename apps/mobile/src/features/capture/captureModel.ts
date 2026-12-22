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

export type ParseFailure = { kind: "offline" } | { kind: "error"; message: string };

/**
 * Classify a parse failure. Status 0 is the API client's "offline /
 * unconfigured" code; everything else shows its message (never "undefined").
 */
export function classifyParseError(status: number | null, message: string | null | undefined): ParseFailure {
  if (status === 0) return { kind: "offline" };
  const m = (message ?? "").trim();
  return { kind: "error", message: m && m !== "undefined" && m !== "null" ? m : "Something went wrong." };
}
