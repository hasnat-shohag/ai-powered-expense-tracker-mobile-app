/**
 * Pure helpers for the expense sheet's read view. Framework-free so Vitest can
 * load it.
 */
import type { Expense } from "@expense/shared";
import { DHAKA_OFFSET_MS } from "../../filters/period";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** ISO instant → "Mon, 21 Dec · 3:45 PM" in Dhaka time. */
export function detailDate(iso: string): string {
  const t = Date.parse(iso);
  const d = new Date((Number.isFinite(t) ? t : Date.now()) + DHAKA_OFFSET_MS);
  const h = d.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${WEEKDAY[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]} · ${h12}:${mm} ${h < 12 ? "AM" : "PM"}`;
}

/** Human label for how the expense was captured. */
export function sourceLabel(source: Expense["source"]): string {
  switch (source) {
    case "voice":
      return "Voice";
    case "image":
      return "Receipt";
    case "sms":
      return "SMS";
    case "notification":
      return "App alert";
    default:
      return "Typed";
  }
}

/** Edit-mode validity: an amount above zero and a non-blank category. */
export function editErrors(e: Pick<Expense, "amount" | "category">): { amount?: string; category?: string } {
  const out: { amount?: string; category?: string } = {};
  if (!(Number.isFinite(e.amount) && e.amount > 0)) out.amount = "Enter an amount";
  if (e.category.trim() === "") out.category = "Pick a category";
  return out;
}
