/**
 * Pure, framework-free logic for the Ask tab: request building (history trim,
 * range resolution with the server's 400-day cap), error wording, suggestion
 * chips and block labels. No react-native / expo imports so it runs under the
 * Node test run.
 */
import type { ChatRequest } from "@expense/shared";
import { DHAKA_OFFSET_MS, previousPeriod, resolvePeriod, type Period } from "../../filters/period";

export type ChatRole = "user" | "assistant";
export type ChatTurn = { role: ChatRole; content: string };

/** Most messages the server accepts per request (oldest are dropped). */
export const MAX_HISTORY = 20;
/** Longest message the server accepts. */
export const MAX_INPUT = 2000;
/** Longest range the server accepts. */
export const MAX_RANGE_DAYS = 400;
/** Caption shown when an "All time" (or long custom) range is cut to the cap. */
export const CLAMP_CAPTION = `Showing the last ${MAX_RANGE_DAYS} days`;

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = MAX_RANGE_DAYS * DAY_MS;

/** Dhaka-local day number of an instant. */
function dhakaDay(ms: number): number {
  return Math.floor((ms + DHAKA_OFFSET_MS) / DAY_MS);
}

/** UTC ISO of Dhaka midnight starting the given Dhaka day number. */
function dayStartIso(day: number): string {
  return new Date(day * DAY_MS - DHAKA_OFFSET_MS).toISOString();
}

export type AskRange = { from: string; to: string; clamped: boolean };

/**
 * UTC ISO bounds [from, to) for a period. "All time" runs from the Dhaka day
 * of the earliest local expense (today when there is none) to the end of
 * today. Any range longer than the server's 400-day cap keeps its end and
 * moves `from` forward; `clamped` says so.
 */
export function resolveAskRange(period: Period, now: Date, earliest: string | null): AskRange {
  let from: string;
  let to: string;
  if (period.kind === "all") {
    const today = dhakaDay(now.getTime());
    const t = earliest ? Date.parse(earliest) : NaN;
    const first = Number.isNaN(t) ? today : Math.min(dhakaDay(t), today);
    from = dayStartIso(first);
    to = dayStartIso(today + 1);
  } else {
    const r = resolvePeriod(period, now);
    // Every non-"all" period is bounded; the fallback is defensive only.
    to = r.to ?? dayStartIso(dhakaDay(now.getTime()) + 1);
    from = r.from ?? new Date(Date.parse(to) - DAY_MS).toISOString();
  }
  const toMs = Date.parse(to);
  if (toMs - Date.parse(from) > MAX_RANGE_MS) {
    return { from: new Date(toMs - MAX_RANGE_MS).toISOString(), to, clamped: true };
  }
  return { from, to, clamped: false };
}

/**
 * The `/api/chat` body for a conversation: contents trimmed (empty ones
 * dropped, each capped at 2000 chars), only the last 20 messages kept, and the
 * period resolved to a range the server accepts.
 */
export function buildRequest(
  messages: ChatTurn[],
  period: Period,
  now: Date,
  earliest: string | null,
): { messages: ChatRequest["messages"]; range: ChatRequest["range"]; clamped: boolean } {
  const cleaned = messages
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_INPUT) }))
    .filter((m) => m.content.length > 0);
  const { from, to, clamped } = resolveAskRange(period, now, earliest);
  return { messages: cleaned.slice(-MAX_HISTORY), range: { from, to }, clamped };
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ChatErrorKind = "offline" | "limit" | "not_configured" | "disabled" | "auth" | "failed";
export type ChatError = { kind: ChatErrorKind; message: string; retryable: boolean };

export const OFFLINE_ERROR: ChatError = {
  kind: "offline",
  message: "Ask needs a connection",
  retryable: true,
};

function field(body: unknown, key: string): unknown {
  return body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
}

/**
 * Calm wording for a failed Ask request. Reads `status` (0 = offline) and the
 * parsed error `body` off the thrown value (the API client's ApiError shape);
 * anything else is a generic, retryable failure.
 */
export function describeChatError(err: unknown): ChatError {
  const status = field(err, "status");
  const code = field(field(err, "body"), "error");
  if (status === 0) return OFFLINE_ERROR;
  if (status === 429) {
    return {
      kind: "limit",
      message: "You've reached today's limit of 30 questions. Try again tomorrow.",
      retryable: false,
    };
  }
  if (status === 503) {
    return {
      kind: "not_configured",
      message: "AI is not set up yet. An admin can add a key in Profile → Admin.",
      retryable: false,
    };
  }
  if (status === 403 && code === "ask_disabled") {
    return { kind: "disabled", message: "Ask is turned off.", retryable: false };
  }
  if (status === 401) {
    return { kind: "auth", message: "Session rejected. Sign out and back in.", retryable: false };
  }
  return { kind: "failed", message: "Something went wrong. Try again.", retryable: true };
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

/** The "compare" suggestion, worded for what the previous period actually is. */
function compareSuggestion(period: Period): string {
  switch (period.kind) {
    case "thisMonth":
      return "Compare with last month";
    case "lastMonth":
    case "month":
      return "Compare with the month before";
    case "thisYear":
      return "Compare with last year";
    case "year":
      return "Compare with the year before";
    case "all":
      return "Show spending by month";
    default:
      return previousPeriod(period) ? "Compare with the previous period" : "Show spending by month";
  }
}

/** Four starter questions for an empty conversation, worded for the period. */
export function suggestionsFor(period: Period): string[] {
  return [
    "Where did most money go?",
    compareSuggestion(period),
    "Biggest expenses",
    "How much on food?",
  ];
}

// ---------------------------------------------------------------------------
// Block labels
// ---------------------------------------------------------------------------

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whether a bars block is keyed by category (bars get category colors). */
export function isCategoryBars(title: string): boolean {
  return title === "By category";
}

/**
 * Display label for one bar. Dates become "Dec 2026" / "5 Dec" ("Week of 5
 * Dec" for weeks), "unknown" payment becomes "Not set", empty keys become
 * "Uncategorized". Never empty, never "undefined"/"null".
 */
export function barLabel(title: string, key: string): string {
  const k = key.trim();
  const month = /^(\d{4})-(\d{2})$/.exec(k);
  if (month) {
    const m = Number(month[2]);
    if (m >= 1 && m <= 12) return `${MONTH_SHORT[m - 1]} ${month[1]}`;
  }
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
  if (day) {
    const m = Number(day[2]);
    if (m >= 1 && m <= 12) {
      const label = `${Number(day[3])} ${MONTH_SHORT[m - 1]}`;
      return title === "By week" ? `Week of ${label}` : label;
    }
  }
  if (title === "By payment method" && (k === "unknown" || k === "")) return "Not set";
  if (k === "" || k === "undefined" || k === "null") return "Uncategorized";
  return k;
}

/** Share of the largest bar, 0–1, for bar widths. Zero or negative max → 0. */
export function barShare(total: number, max: number): number {
  if (!(max > 0) || !(total > 0)) return 0;
  return Math.min(1, total / max);
}

/** Delta line under a metric; up = more spending = negative tone. Null when nothing to compare. */
export function deltaText(
  pct: number | null,
): { text: string; tone: "positive" | "negative" | "muted" } | null {
  if (pct === null || !Number.isFinite(pct)) return null;
  const n = Math.round(pct);
  if (n === 0) return { text: "Same as the earlier period", tone: "muted" };
  return {
    text: `${n > 0 ? "▲" : "▼"} ${Math.abs(n)}% vs the earlier period`,
    tone: n > 0 ? "negative" : "positive",
  };
}
