/**
 * Pure helpers for the Activity list: Dhaka-day grouping and labels.
 * Framework-free (no react-native / expo imports) so Vitest can load it.
 */
import type { Expense } from "@expense/shared";
import { DHAKA_OFFSET_MS } from "../../filters/period";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type DayGroup = {
  /** Dhaka-local calendar day, YYYY-MM-DD. */
  day: string;
  /** Sum of `items` amounts. */
  total: number;
  items: Expense[];
};

/** ISO instant → Dhaka-local YYYY-MM-DD. */
export function dhakaDay(iso: string): string {
  return new Date(Date.parse(iso) + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Group expenses by Dhaka day, keeping the input order of days (first seen)
 * and of items within a day. A day split across pages merges into one group.
 */
export function groupByDay(expenses: Expense[]): DayGroup[] {
  const groups: DayGroup[] = [];
  const byDay = new Map<string, DayGroup>();
  for (const e of expenses) {
    const day = dhakaDay(e.spentAt);
    let g = byDay.get(day);
    if (!g) {
      g = { day, total: 0, items: [] };
      byDay.set(day, g);
      groups.push(g);
    }
    g.items.push(e);
    g.total += e.amount;
  }
  // Avoid float drift (0.1 + 0.2) in displayed totals.
  for (const g of groups) g.total = Math.round(g.total * 100) / 100;
  return groups;
}

/** Section header: "Today", "Yesterday", else "Mon, 21 Dec" (+ year if not this year). */
export function dayHeaderLabel(day: string, now: Date = new Date()): string {
  const today = dhakaDay(now.toISOString());
  if (day === today) return "Today";
  const yesterday = new Date(Date.parse(`${today}T00:00:00.000Z`) - DAY_MS)
    .toISOString()
    .slice(0, 10);
  if (day === yesterday) return "Yesterday";
  const d = new Date(`${day}T00:00:00.000Z`);
  const base = `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === Number(today.slice(0, 4)) ? base : `${base} ${d.getUTCFullYear()}`;
}

/** ISO instant → "3:45 PM" in Dhaka time (no Intl; Hermes support is partial). */
export function dhakaTime(iso: string): string {
  const d = new Date(Date.parse(iso) + DHAKA_OFFSET_MS);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
