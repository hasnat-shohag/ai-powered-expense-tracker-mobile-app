/**
 * Lenient amount parsing for the expense forms. Users type partial numbers,
 * stray currency glyphs, and separators while editing; the field must never
 * throw or produce NaN. Anything unparseable collapses to 0 (an invalid row the
 * Save gate then blocks), never a crash.
 */

/** Parse a partially-typed amount to a non-negative number (0 on garbage). */
export function parseAmount(t: string): number {
  const n = Number(t.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const SYMBOLS: Record<string, string> = {
  BDT: "৳", // U+09F3, carried by Noto Sans Bengali
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
};

const cents = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/**
 * Display an amount: `1234.5` → `৳1,234.50`, `1820` → `৳1,820`. Plain
 * Western grouping; ".00" is dropped for whole values. Unknown currency codes
 * fall back to a `CODE ` prefix. Non-finite input renders as zero.
 */
export function formatAmount(n: number, currency = "BDT"): string {
  const v = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  const abs = Math.abs(v);
  const digits = Number.isInteger(abs) ? whole.format(abs) : cents.format(abs);
  const code = currency.trim().toUpperCase() || "BDT";
  const symbol = SYMBOLS[code] ?? `${code} `;
  return `${v < 0 ? "-" : ""}${symbol}${digits}`;
}
