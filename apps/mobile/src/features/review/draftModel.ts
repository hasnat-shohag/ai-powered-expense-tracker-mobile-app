/**
 * Pure helpers for the Review screen: per-row validation, the save total and
 * label, Dhaka date/time editing, category options and payment toggling.
 * Framework-free (no react-native / expo imports) so Vitest can load it.
 */
import type { Expense } from "@expense/shared";
import { formatAmount } from "../../lib/amount";
import { DHAKA_OFFSET_MS } from "../../filters/period";

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const NOTE_MAX = 280;
export const PAYMENT_METHODS = ["Cash", "bKash", "Card", "Bank", "Other"] as const;

export type RowErrors = { amount?: string; category?: string };

/** Inline errors for one draft row; empty object when the row can be saved. */
export function rowErrors(e: Pick<Expense, "amount" | "category">): RowErrors {
  const out: RowErrors = {};
  if (!(Number.isFinite(e.amount) && e.amount > 0)) out.amount = "Enter an amount";
  if (e.category.trim() === "") out.category = "Pick a category";
  return out;
}

export function isRowValid(e: Pick<Expense, "amount" | "category">): boolean {
  const r = rowErrors(e);
  return !r.amount && !r.category;
}

/** True when there is at least one row and every row is valid. */
export function canSave(items: Pick<Expense, "amount" | "category">[]): boolean {
  return items.length > 0 && items.every(isRowValid);
}

/** Sum of finite, non-negative amounts. */
export function draftTotal(items: Pick<Expense, "amount">[]): number {
  return items.reduce((s, x) => s + (Number.isFinite(x.amount) && x.amount > 0 ? x.amount : 0), 0);
}

/** The draft's display currency: the rows' shared code, else BDT. */
export function draftCurrency(items: Pick<Expense, "currency">[]): string {
  const first = items[0]?.currency?.trim();
  if (!first) return "BDT";
  return items.every((x) => x.currency?.trim() === first) ? first : "BDT";
}

/** "Save 3 expenses · ৳1,240"; "Nothing to save" when empty. */
export function saveLabel(items: Pick<Expense, "amount" | "currency">[]): string {
  const n = items.length;
  if (n === 0) return "Nothing to save";
  const noun = n === 1 ? "expense" : "expenses";
  return `Save ${n} ${noun} · ${formatAmount(draftTotal(items), draftCurrency(items))}`;
}

/** Trim free-text fields and cap the note before saving. */
export function cleanRow<T extends Pick<Expense, "category" | "note">>(e: T): T {
  return { ...e, category: e.category.trim(), note: e.note.trim().slice(0, NOTE_MAX) };
}

/** Amount field text for a value (0 → empty so the placeholder shows). */
export function amountText(n: number): string {
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

// ---- Dhaka date / time -------------------------------------------------------

/** ISO instant → Dhaka `{ ymd: "YYYY-MM-DD", hm: "HH:mm" }`. */
export function dhakaParts(iso: string): { ymd: string; hm: string } {
  const t = Date.parse(iso);
  const s = new Date((Number.isFinite(t) ? t : Date.now()) + DHAKA_OFFSET_MS).toISOString();
  return { ymd: s.slice(0, 10), hm: s.slice(11, 16) };
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const HM = /^(\d{1,2}):(\d{2})$/;

/**
 * Dhaka local date + time text → UTC ISO instant, or null when either part is
 * not a real date / time.
 */
export function fromDhakaParts(ymd: string, hm: string): string | null {
  const d = YMD.exec(ymd.trim());
  const t = HM.exec(hm.trim());
  if (!d || !t) return null;
  const [y, m, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [h, min] = [Number(t[1]), Number(t[2])];
  if (h > 23 || min > 59) return null;
  const ms = Date.UTC(y, m - 1, day, h, min);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return new Date(ms - DHAKA_OFFSET_MS).toISOString();
}

/** Dhaka YYYY-MM-DD for today (offset 0) or N days back. */
export function dhakaYmd(now: Date, daysBack = 0): string {
  return new Date(now.getTime() + DHAKA_OFFSET_MS - daysBack * DAY_MS).toISOString().slice(0, 10);
}

/** "Today, 14:30" / "Yesterday, 09:05" / "3 Dec, 14:30" / "3 Dec 2025, 14:30". */
export function dateLabel(iso: string, now: Date = new Date()): string {
  const { ymd, hm } = dhakaParts(iso);
  if (ymd === dhakaYmd(now)) return `Today, ${hm}`;
  if (ymd === dhakaYmd(now, 1)) return `Yesterday, ${hm}`;
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const sameYear = y === Number(dhakaYmd(now).slice(0, 4));
  return `${d} ${MONTH_SHORT[m - 1]}${sameYear ? "" : ` ${y}`}, ${hm}`;
}

// ---- Category / payment ------------------------------------------------------

/**
 * Picker options: canonical categories first (in their order), then the
 * user's existing categories, then any extra (e.g. the row's current or other
 * draft rows'), de-duplicated case-insensitively, blanks dropped.
 */
export function categoryOptions(
  canonical: string[],
  existing: string[],
  extra: string[] = [],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...canonical, ...existing, ...extra]) {
    const v = raw.trim();
    const k = v.toLowerCase();
    if (!v || k === "undefined" || k === "null" || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

export function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

/** Tap a payment chip: select it, or clear when it is already selected. */
export function togglePayment(current: string | null, method: string): string | null {
  return sameText(current, method) ? null : method;
}

/** Currency glyph or code prefix shown before the amount field: "৳", "$", "AED ". */
export function currencyPrefix(code: string): string {
  return formatAmount(0, code).slice(0, -1);
}
