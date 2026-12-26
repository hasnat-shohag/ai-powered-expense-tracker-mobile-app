/** Text helpers shared by the SMS parsers. Pure: no I/O, no platform APIs. */

/** Regex source for an amount: "5000", "1,000.00" and the Indian-style "1,00,000.50". */
export const AMOUNT = String.raw`(\d[\d,]*(?:\.\d+)?)`;

const INVISIBLE = new Set(["\ufeff", "\ufffd", "\uffff", "\u200b"]);
const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bangla digits (০-৯) to ASCII, so one amount pattern reads both scripts. */
export function asciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)));
}

/**
 * Strip BOMs, replacement and control characters, keep line breaks (several
 * layouts are one field per line), trim each line, and turn Bangla digits into
 * ASCII.
 */
export function cleanText(text: string): string {
  const unified = text.replace(/\r\n?/g, "\n");
  let kept = "";
  for (const ch of unified) {
    if (ch === "\n" || (ch.charCodeAt(0) >= 32 && !INVISIBLE.has(ch))) kept += ch;
  }
  return asciiDigits(
    kept
      .split("\n")
      .map((l) => l.trim())
      .join("\n")
      .trim(),
  );
}

/** "1,00,000.00" → 100000. Throws on anything that is not a number. */
export function parseAmount(raw: string): number {
  const n = Number(raw.replace(/,/g, "").trim().replace(/\.$/, ""));
  if (!Number.isFinite(n)) throw new Error(`not an amount: ${raw}`);
  return n;
}

/** Sender masks compared case- and punctuation-insensitively: "City Bank" → "citybank". */
export function normaliseSender(sender: string): string {
  return sender.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** First capture group of `pattern` in `text`, or null. */
export function groupOrNull(pattern: RegExp, text: string): string | null {
  const m = pattern.exec(text);
  return m?.[1] ?? null;
}

/**
 * Small, stable, non-cryptographic hash (FNV-1a, two 32-bit lanes) as 16 hex
 * chars. Used only for dedupe keys, never for anything secret.
 */
export function stableHash(input: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (i & 0xff), 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
