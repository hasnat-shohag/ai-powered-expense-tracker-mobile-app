/**
 * Presentation helpers for dates and expense titles. Dates render in
 * Asia/Dhaka regardless of the device's own zone, since every expense is
 * stamped in Dhaka local time. Amounts are formatted by `lib/amount`.
 */

import type { Expense } from "@expense/shared";

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Dhaka",
});

/** ISO instant → `25 Sep`, in Dhaka local time. */
export function formatDay(iso: string): string {
  return dayFmt.format(new Date(iso));
}

const monthFmt = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Dhaka",
});

/** `{year:2026, month:9}` → `September 2026`. month is 1–12. */
export function formatMonthLabel(year: number, month: number): string {
  // Noon UTC on the 1st stays inside the target month after the +6h Dhaka shift.
  return monthFmt.format(new Date(Date.UTC(year, month - 1, 1, 12)));
}

/** The single title rule for an expense: its note, else its category. */
export function expenseTitle(e: Expense): string {
  return e.note || e.category;
}
