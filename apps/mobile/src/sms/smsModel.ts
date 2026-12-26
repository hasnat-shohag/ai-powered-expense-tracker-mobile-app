/**
 * Pure decisions for messages read from SMS or shared into the app: what to
 * store, what goes to review, what goes to the Parse model, and how a stored
 * message becomes a draft expense. Framework-free so Vitest can load it.
 */
import { sms, type Expense } from "@expense/shared";

/** Where a stored message stands. */
export type SmsStatus =
  /** An expense waiting on the review screen. */
  | "pending"
  /** Confirmed on review; `expense_id` points at the saved row. */
  | "confirmed"
  /** Removed on review: the user said it isn't an expense. */
  | "rejected"
  /** Money in, or money moved between your own accounts. Kept only for dedupe. */
  | "skipped"
  /** No rule could read it; queued for the Parse model. */
  | "sent_to_parse"
  /** No rule could read it, and it stays on the phone (fallback off, or not from a known bank or wallet). */
  | "unread";

export type SmsKindStored = sms.SmsKind | "unreadable";

/** Fields kept from a rule-read transaction, stored as JSON in `parsed`. */
export interface SmsParsed {
  institution: string;
  amount: number;
  currency: string;
  description: string;
  paymentMethod: string;
  reference: string | null;
}

/** A message as it is stored in `sms_inbox`. */
export interface SmsRecord {
  dedupeKey: string;
  sender: string;
  /** Masked body: balances and long numbers hidden. */
  body: string;
  receivedAt: string;
  kind: SmsKindStored;
  status: SmsStatus;
  parsed: SmsParsed | null;
}

/**
 * Decide what to keep for one message. Returns null when the message should
 * not be stored at all (OTP, promotion, failed payment, not money, or a
 * personal text no rule can read).
 *
 * Only messages from a known bank or wallet sender go to the AI fallback, so a
 * personal chat that happens to mention money never leaves the phone, as the
 * disclosure screen promises.
 */
export function planSms(
  input: { sender: string; body: string; receivedAt: number },
  opts: { aiFallback: boolean },
): SmsRecord | null {
  const reading = sms.readSms(input.sender, input.body);
  if (reading.status === "ignored") return null;
  const base = {
    dedupeKey: sms.smsDedupeKey(input.sender, input.body, input.receivedAt, reading),
    sender: input.sender.trim() || "Unknown sender",
    body: sms.maskSms(input.body),
    receivedAt: new Date(input.receivedAt).toISOString(),
  };
  if (reading.status === "unreadable") {
    if (!reading.knownSender && isPersonalNumber(input.sender)) return null;
    const toAi = opts.aiFallback && reading.knownSender;
    return { ...base, kind: "unreadable", status: toAi ? "sent_to_parse" : "unread", parsed: null };
  }
  const { txn } = reading;
  return {
    ...base,
    kind: reading.kind,
    status: reading.kind === "expense" ? "pending" : "skipped",
    parsed: {
      institution: reading.institution,
      amount: txn.amount,
      currency: txn.currency,
      description: sms.smsNote(txn),
      paymentMethod: reading.paymentMethod,
      reference: txn.reference,
    },
  };
}

/**
 * True for a sender that is a person's phone number (+8801711..., 01711...).
 * Banks and wallets send from names (bKash, EBL) or short codes (16216).
 */
export function isPersonalNumber(sender: string): boolean {
  return /^\+?\d{10,}$/.test(sender.replace(/[\s()-]/g, ""));
}

/**
 * A pending message as an editable draft row. `category` is what the user
 * picked last time for the same merchant, else blank (picked on review).
 */
export function smsToExpense(
  rec: { body: string; receivedAt: string; parsed: SmsParsed },
  ids: { id: string; groupId: string; now: string },
  category: string,
): Expense {
  return {
    id: ids.id,
    groupId: ids.groupId,
    amount: rec.parsed.amount,
    currency: rec.parsed.currency || "BDT",
    category,
    note: rec.parsed.description.slice(0, 280),
    paymentMethod: rec.parsed.paymentMethod,
    source: "sms",
    rawInput: rec.body,
    receiptKey: null,
    spentAt: rec.receivedAt,
    createdAt: ids.now,
    updatedAt: ids.now,
    deletedAt: null,
  };
}

/**
 * Split a reviewed SMS draft into what was confirmed (kept rows) and what
 * was rejected (rows the user removed). `links` maps draft expense id → inbox id.
 */
export function reviewOutcome(
  links: Record<string, string>,
  savedIds: string[],
): { confirmed: { smsId: string; expenseId: string }[]; rejected: string[] } {
  const saved = new Set(savedIds);
  const confirmed: { smsId: string; expenseId: string }[] = [];
  const rejected: string[] = [];
  for (const [expenseId, smsId] of Object.entries(links)) {
    if (saved.has(expenseId)) confirmed.push({ smsId, expenseId });
    else rejected.push(smsId);
  }
  return { confirmed, rejected };
}

/** Text sent to the Parse model for a message no rule could read. */
export function parseHint(body: string): string {
  return `Bank or mobile wallet SMS. Record only money that left the account; if none did, return no expenses.\n${body}`;
}

/** First import reads this far back. */
export const BACKFILL_DAYS = 30;

/** "3 expenses from messages" / "1 expense from messages". */
export function smsBannerLabel(n: number): string {
  return `${n} ${n === 1 ? "expense" : "expenses"} from messages`;
}
