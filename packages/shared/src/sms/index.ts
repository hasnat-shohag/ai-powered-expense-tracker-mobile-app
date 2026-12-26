/**
 * Reading bank and mobile-banking SMS on the phone.
 *
 * `readSms` is the whole pipeline for one message: drop what is clearly not a
 * money message (OTPs, promotions, failed payments), parse known layouts with
 * the per-institution rules, and say what the transaction means for an expense
 * tracker. It is pure, so the app and the API share it and Vitest tests it.
 */
import { PARSERS, type BankParser, type Institution, type SmsTransaction } from "./banks.js";
import { cleanText, normaliseSender, stableHash } from "./text.js";

export { PARSERS, type BankParser, type Institution, type SmsTransaction, type Direction } from "./banks.js";
export { cleanText, normaliseSender, stableHash, asciiDigits, parseAmount } from "./text.js";

/** What a money message means here. Only `expense` goes to review. */
export type SmsKind = "expense" | "income" | "transfer";

export type SmsReading =
  | {
      status: "transaction";
      institution: Institution;
      txn: SmsTransaction;
      kind: SmsKind;
      /** The app's payment method label: "bKash", "Nagad", "Card", "Bank", ... */
      paymentMethod: string;
    }
  | {
      /** Looks like a money message, but no rule could read it. */
      status: "unreadable";
      institution: Institution | null;
      knownSender: boolean;
    }
  | {
      /** Not a money message, or one that moved no money (OTP, promo, failed). */
      status: "ignored";
      reason: "otp" | "promo" | "failed" | "no_money";
    };

const BY_SENDER = new Map<string, BankParser>();
for (const p of PARSERS) for (const id of p.senderIds) BY_SENDER.set(normaliseSender(id), p);

/** The institution behind a sender mask ("bKash", "16216", "EBL", ...), or null. */
export function institutionForSender(sender: string): Institution | null {
  return BY_SENDER.get(normaliseSender(sender))?.institution ?? null;
}

/** Every known sender mask, for the phone-side filter. */
export function knownSenderIds(): string[] {
  return PARSERS.flatMap((p) => p.senderIds.map(normaliseSender));
}

/** A one-time code: the code word near a 4-8 digit number, in either order. Warnings like "never share your OTP" carry no code, so they don't match. */
const OTP =
  /(?:\bOTP\b|one[-\s]?time\s+(?:pass(?:word|code)?|pin|code)|verification\s+code|security\s+code|passcode|ওটিপি|ভেরিফিকেশন\s+কোড)[^\n]{0,40}?\b\d{4,8}\b|\b\d{4,8}\b\s+is\s+(?:your|the)\s+(?:\w+\s+)?(?:OTP|verification\s+code|code)\b/i;
const PROMO = /\b(offer|discount|cashback\s+on\s+your\s+next|T&C|win\b|get\s+\d+%|limited\s+time|apply\s+now|click\s+here|https?:\/\/)/i;
const FAILED = /\b(failed|unsuccessful|declined|insufficient|could\s+not\s+be\s+processed|has\s+been\s+cancel+ed)\b/i;
/** An amount next to a currency word or sign, in either order. */
const AMOUNT_NEAR_CURRENCY = /(?:\b(?:Tk|BDT|USD|Taka)\.?|৳)\s*\d|\d[\d,]*(?:\.\d+)?\s*(?:Tk|BDT|Taka|টাকা)\b/i;
const MONEY_WORD =
  /\b(debited|credited|purchase[ds]?|payment|paid|sent|send\s+money|cash\s*(?:out|in|wd)|withdra\w*|received|transfer\w*|bill|txn|transaction|recharge|POS|thanks\s+for\s+using)\b|খরচ|পেমেন্ট|পরিশোধ|প্রেরণ|উত্তোলন|জমা|ক্রয়|লেনদেন/i;

/**
 * Cheap filter that runs before anything is stored: does this look like a
 * money message at all? The native receiver runs the same idea in Kotlin.
 */
export function looksFinancial(body: string): boolean {
  const text = cleanText(body);
  return AMOUNT_NEAR_CURRENCY.test(text) && MONEY_WORD.test(text);
}

/** Debits that only move your own money: cash withdrawals, wallet top-ups, savings. */
const TRANSFER = /\bcash\s*(?:out|wd)\b|\bATM\b|withdrawal|\bbKash\s+transfer\b|\badd\s+money\b|\bDPS\b|to\s+own\s+account/i;

function kindOf(t: SmsTransaction): SmsKind {
  if (t.direction === "credit") return "income";
  return TRANSFER.test(t.description) ? "transfer" : "expense";
}

function paymentMethodOf(p: BankParser, t: SmsTransaction): string {
  if (p.wallet) return p.institution;
  return t.card ? "Card" : "Bank";
}

/** Read one SMS. `sender` is the address or mask it came from. */
export function readSms(sender: string, body: string): SmsReading {
  const text = cleanText(body);
  if (OTP.test(text)) return { status: "ignored", reason: "otp" };
  const parser = BY_SENDER.get(normaliseSender(sender)) ?? null;
  const candidates = parser ? [parser] : PARSERS;
  for (const p of candidates) {
    const t = p.parse(text);
    if (t && t.amount > 0) {
      return { status: "transaction", institution: p.institution, txn: t, kind: kindOf(t), paymentMethod: paymentMethodOf(p, t) };
    }
  }
  if (PROMO.test(text)) return { status: "ignored", reason: "promo" };
  if (FAILED.test(text)) return { status: "ignored", reason: "failed" };
  if (!looksFinancial(text)) return { status: "ignored", reason: "no_money" };
  return { status: "unreadable", institution: parser?.institution ?? null, knownSender: !!parser };
}

/**
 * Hide what a stored copy does not need: balances and long digit runs (phone
 * and account numbers keep their last 3 digits). Transaction ids stay, since
 * dedupe needs them.
 */
export function maskSms(body: string): string {
  return cleanText(body)
    .replace(
      /((?:Avl\.?\s*)?(?:Balance|Bal|C\/B)\s*(?:is|:)?\s*(?:Tk\.?|BDT|৳)?\s*)\d[\d,]*(?:\.\d+)?/gi,
      "$1***",
    )
    .replace(/\d{5,}(\d{3})\b/g, (m, last: string) => "*".repeat(m.length - 3) + last);
}

/**
 * Key that says "same transaction". The institution's own id when the SMS has
 * one, else a hash of the sender, the cleaned body and the minute it arrived.
 */
export function smsDedupeKey(sender: string, body: string, receivedAtMs: number, reading?: SmsReading): string {
  if (reading?.status === "transaction" && reading.txn.reference) {
    return `${reading.institution}:${reading.txn.reference}`.toLowerCase();
  }
  const minute = Math.floor(receivedAtMs / 60_000);
  return `h:${stableHash(`${normaliseSender(sender)}|${cleanText(body)}|${minute}`)}`;
}

/** Note text for an expense row, capped at the schema's 280 characters. */
export function smsNote(t: SmsTransaction): string {
  return t.description.slice(0, 280);
}
