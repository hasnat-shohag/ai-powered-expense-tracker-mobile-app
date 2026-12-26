/**
 * Per-institution SMS layouts for Bangladeshi banks and wallets.
 *
 * Ported to TypeScript from bd-trx-parser (https://github.com/nadimtuhin/bd-trx-parser):
 *
 *   MIT License
 *   Copyright (c) 2026 Nadim Tuhin
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * Parsers receive text that has been through `cleanText` and return null for
 * anything they do not recognise (OTPs, promos, ...).
 */
import { AMOUNT, groupOrNull, parseAmount } from "./text.js";

export type Institution =
  | "bKash"
  | "Nagad"
  | "PathaoPay"
  | "EBL"
  | "DBBL"
  | "City Bank"
  | "City AMEX"
  | "AIBL"
  | "Midland Bank";

export type Direction = "debit" | "credit";

/** One transaction read out of an SMS. */
export interface SmsTransaction {
  institution: Institution;
  direction: Direction;
  amount: number;
  currency: string;
  /** Short human description: "Payment to SHOPNO", "POS Purchase", merchant name. */
  description: string;
  /** Masked account or card as the SMS shows it, "wallet" for MFS wallets, or null. */
  account: string | null;
  /** The institution's transaction id (bKash TrxID, Nagad TxnID, ...), when present. */
  reference: string | null;
  /** True when the money moved through a card (purchase, POS, card payment). */
  card: boolean;
}

export interface BankParser {
  institution: Institution;
  /** True for mobile wallets (bKash, Nagad, PathaoPay). */
  wallet: boolean;
  /** Sender masks this institution uses, compared with `normaliseSender`. */
  senderIds: string[];
  parse(text: string): SmsTransaction | null;
}

const WALLET = "wallet";

function txn(
  institution: Institution,
  direction: Direction,
  amount: string,
  description: string,
  account: string | null,
  extra: Partial<Pick<SmsTransaction, "currency" | "reference" | "card">> = {},
): SmsTransaction {
  return {
    institution,
    direction,
    amount: parseAmount(amount),
    currency: (extra.currency ?? "BDT").toUpperCase(),
    description: description.trim(),
    account,
    reference: extra.reference ?? null,
    card: extra.card ?? false,
  };
}

// ---- bKash ------------------------------------------------------------------

const BK_TK = String.raw`Tk\.?\s*(?<amount>\d[\d,]*(?:\.\d+)?)`;

function stripMerchantSuffix(name: string): string {
  return name.replace(/\s*TrxID.*$/i, "").replace(/-RM\d+$/, "").trim();
}

function who(m: RegExpExecArray): string {
  return (m.groups?.who ?? "").trim().replace(/\.$/, "");
}

type Layout = [RegExp, Direction, (m: RegExpExecArray) => string];

// Checked in order; the first match wins. A reversal mentions the original
// debit, so it must come before the debit layouts.
const BKASH_LAYOUTS: Layout[] = [
  [
    new RegExp(
      String.raw`(?<what>Send\s+Money|Payment|Cash\s+Out)\s+(?:of\s+)?${BK_TK}(?:\s+to\s+(?<who>\S+))?[^.\n]*?\breversed\b`,
      "i",
    ),
    "credit",
    (m) => `Reversal: ${(m.groups?.what ?? "").split(/\s+/).join(" ")}${m.groups?.who ? ` to ${who(m)}` : ""}`,
  ],
  [
    new RegExp(String.raw`Payment\s+(?:of\s+)?${BK_TK}\s+to\s+(?<who>.+?)\s+(?:is\s+)?successful`, "i"),
    "debit",
    (m) => `Payment to ${stripMerchantSuffix(m.groups?.who ?? "")}`,
  ],
  [
    new RegExp(String.raw`Cash\s+Out\s+${BK_TK}(?:\s+to\s+(?<who>\S+))?`, "i"),
    "debit",
    (m) => (m.groups?.who ? `Cash Out to ${who(m)}` : "Cash Out"),
  ],
  [
    new RegExp(String.raw`Cash\s+In\s+${BK_TK}(?:\s+from\s+(?<who>\S+))?`, "i"),
    "credit",
    (m) => (m.groups?.who ? `Cash In from ${who(m)}` : "Cash In"),
  ],
  [
    new RegExp(String.raw`Send\s+Money\s+${BK_TK}(?:\s+to\s+(?<who>\S+))?`, "i"),
    "debit",
    (m) => (m.groups?.who ? `Send Money to ${who(m)}` : "Send Money"),
  ],
  [
    new RegExp(String.raw`You\s+have\s+received\s+${BK_TK}\s+from\s+(?<who>\S+)`, "i"),
    "credit",
    (m) => `Received from ${who(m)}`,
  ],
  [new RegExp(String.raw`received\s+remittance.*?Amount:\s*${BK_TK}`, "is"), "credit", () => "Remittance received"],
  [
    new RegExp(String.raw`govt\.?\s*incentive.*?Amount:\s*${BK_TK}`, "is"),
    "credit",
    () => "Govt. incentive for remittance",
  ],
  [
    new RegExp(String.raw`Recharge\s+request\s+of\s+${BK_TK}\s+for\s+(?<who>\S+)`, "i"),
    "debit",
    (m) => `Mobile Recharge (${who(m)})`,
  ],
  [
    new RegExp(
      String.raw`Bill\s+successfully\s+paid.*?Biller:\s*(?<who>[^\n]+?)\s*(?:\n|$).*?Amount:\s*${BK_TK}`,
      "is",
    ),
    "debit",
    (m) => `Bill: ${(m.groups?.who ?? "").trim()}`,
  ],
  [new RegExp(String.raw`${BK_TK}\s+returned`, "i"), "credit", () => "Refund (failed recharge)"],
  [new RegExp(String.raw`received\s+Cashback\s+${BK_TK}`, "i"), "credit", () => "Cashback"],
  [
    new RegExp(String.raw`received\s+deposit.*?${BK_TK}\s+from\s+(?<who>.+?)\.?\s*Fee`, "is"),
    "credit",
    (m) => `Deposit from ${(m.groups?.who ?? "").trim()}`,
  ],
];

const bkash: BankParser = {
  institution: "bKash",
  wallet: true,
  senderIds: ["bKash", "16247"],
  parse(text) {
    for (const [re, direction, describe] of BKASH_LAYOUTS) {
      const m = re.exec(text);
      if (m) {
        return txn("bKash", direction, m.groups?.amount ?? "", describe(m), WALLET, {
          reference: groupOrNull(/TrxID:?\s*(\w+)/i, text),
        });
      }
    }
    return null;
  },
};

// ---- Nagad ------------------------------------------------------------------

const TK = String.raw`Tk\.?\s*${AMOUNT}`;
const NAGAD_HEADER = /^(Money\s+Received|Cash\s+In|Cash\s+Out|Send\s+Money|Payment)\b/im;
const NAGAD_AMOUNT = new RegExp(String.raw`^Amount:\s*${TK}`, "im");
const NAGAD_COUNTERPARTY = /^(?:Sender|Receiver|Uddokta|Agent|Merchant):\s*([^\n]+?)\s*$/im;
const NAGAD_ACTIONS: Record<string, [Direction, string, string]> = {
  "money received": ["credit", "Money Received", "from"],
  "cash in": ["credit", "Cash In", "from"],
  "cash out": ["debit", "Cash Out", "to"],
  "send money": ["debit", "Send Money", "to"],
  payment: ["debit", "Payment", "to"],
};

const nagad: BankParser = {
  institution: "Nagad",
  wallet: true,
  senderIds: ["NAGAD", "16167"],
  parse(text) {
    const header = NAGAD_HEADER.exec(text);
    const amount = NAGAD_AMOUNT.exec(text);
    if (!header || !amount) return null;
    const action = NAGAD_ACTIONS[(header[1] ?? "").toLowerCase().split(/\s+/).join(" ")];
    if (!action) return null;
    const [direction, label, prep] = action;
    const party = groupOrNull(NAGAD_COUNTERPARTY, text);
    return txn("Nagad", direction, amount[1] ?? "", party ? `${label} ${prep} ${party}` : label, WALLET, {
      reference: groupOrNull(/TxnID:?\s*(\w+)/i, text),
    });
  },
};

// ---- PathaoPay --------------------------------------------------------------

const PATHAO_PAID = new RegExp(String.raw`Paid\s+to\s+(.+?)[.\n].*?Amount:?\s+BDT\s*${AMOUNT}`, "is");

const pathaoPay: BankParser = {
  institution: "PathaoPay",
  wallet: true,
  senderIds: ["PathaoPay", "Pathao Pay", "Pathao"],
  parse(text) {
    const m = PATHAO_PAID.exec(text);
    if (!m) return null;
    return txn("PathaoPay", "debit", m[2] ?? "", `Paid to ${(m[1] ?? "").trim()}`, WALLET, {
      reference: groupOrNull(/(?:Txn|Trx)\s*ID:?\s*(\w+)/i, text),
    });
  },
};

// ---- Dutch-Bangla Bank ------------------------------------------------------

const DBBL_TXN = new RegExp(
  String.raw`A/C\s+([\d*]+)\s+(credited|debited)\s*(?:\(([^)]*)\))?\s*by\s+Tk\.?\s*${AMOUNT}`,
  "i",
);

const dbbl: BankParser = {
  institution: "DBBL",
  wallet: false,
  senderIds: ["DBBL", "16216", "DutchBangla"],
  parse(text) {
    const m = DBBL_TXN.exec(text);
    if (!m) return null;
    const [, account, dir, description, amount] = m;
    const desc = (description ?? "").trim() || "Transfer";
    return txn("DBBL", dir?.toLowerCase() === "credited" ? "credit" : "debit", amount ?? "", desc, account ?? null, {
      card: /\bPOS\b|purchase/i.test(desc),
    });
  },
};

// ---- Eastern Bank -----------------------------------------------------------

const CARD = String.raw`([\d*]+)`;
const EBL_PURCHASE = new RegExp(
  String.raw`Purchase\s+txn\s+(BDT|USD)\s*${AMOUNT}\s+from\s+(.+?)\.\s*Card\s+${CARD}`,
  "is",
);
const EBL_CARD_OTHER = new RegExp(
  String.raw`EBL CARDS:\s*(.+?)\s+(BDT|USD)\s*${AMOUNT}\s+(?:using|from)\s+.*?Card\s+${CARD}`,
  "is",
);
const EBL_CARD_PAYMENT = new RegExp(
  String.raw`Payment\s+of\s+(BDT|USD)\s*${AMOUNT}\s+credited\s+to\s+Card\s+${CARD}`,
  "i",
);
const EBL_CARD_REVERSAL = new RegExp(
  String.raw`Purchase\s+transaction\s+(BDT|USD)\s*${AMOUNT}\s+has\s+been\s+reversed\s+to\s+card\s+${CARD}`,
  "i",
);
const EBL_CASH_WD = new RegExp(String.raw`Cash\s+WD\s+BDT\s*${AMOUNT}\s+from\s+(.+?)\.\s*Card\s+${CARD}`, "is");
const EBL_SAVINGS = new RegExp(
  String.raw`\bA/?C\s+([\d*]+)\s+is\s+(credited|debited)\s+with\s+BDT\s*${AMOUNT}\s*([^.\n]*)`,
  "i",
);

function eblAccount(text: string, card: string): string {
  if (text.toUpperCase().includes("EBL CARDS")) return card;
  return groupOrNull(/A\/C\s+([\d*]+)\s+Balance/i, text) ?? card;
}

const ebl: BankParser = {
  institution: "EBL",
  wallet: false,
  senderIds: ["EBL", "EBLBANK", "EBL CARDS"],
  parse(text) {
    let m: RegExpExecArray | null;
    if ((m = EBL_PURCHASE.exec(text))) {
      const [, cur, amount, merchant, card] = m;
      return txn("EBL", "debit", amount ?? "", merchant ?? "", eblAccount(text, card ?? ""), { currency: cur, card: true });
    }
    if ((m = EBL_CARD_OTHER.exec(text))) {
      const [, label, cur, amount, card] = m;
      return txn("EBL", "debit", amount ?? "", label ?? "", card ?? null, { currency: cur, card: true });
    }
    if ((m = EBL_CARD_PAYMENT.exec(text))) {
      const [, cur, amount, card] = m;
      return txn("EBL", "credit", amount ?? "", `Card payment (${(cur ?? "").toUpperCase()})`, card ?? null, {
        currency: cur,
        card: true,
      });
    }
    if ((m = EBL_CARD_REVERSAL.exec(text))) {
      const [, cur, amount, card] = m;
      return txn("EBL", "credit", amount ?? "", "Reversal", card ?? null, { currency: cur, card: true });
    }
    if ((m = EBL_CASH_WD.exec(text))) {
      const [, amount, location, card] = m;
      return txn("EBL", "debit", amount ?? "", `ATM Cash WD (${(location ?? "").trim()})`, eblAccount(text, card ?? ""));
    }
    if ((m = EBL_SAVINGS.exec(text))) {
      const [, account, dir, amount, rest] = m;
      return txn(
        "EBL",
        dir?.toLowerCase() === "credited" ? "credit" : "debit",
        amount ?? "",
        (rest ?? "").trim() || "Transfer",
        account ?? null,
      );
    }
    return null;
  },
};

// ---- City Bank --------------------------------------------------------------

const CITY_ACCOUNT = String.raw`A/C[:\s]*([\d*]+)`;
const CITY_LINE = new RegExp(String.raw`Tk\.?\s*${AMOUNT}\s+(Deposit|Withdrawal|Purchased)\b`, "i");
const CITY_SENTENCE = new RegExp(
  String.raw`Tk\.?\s*${AMOUNT}\s+(?:has\s+been\s+)?(credited\s+to|debited\s+from)\s+(?:your\s+)?${CITY_ACCOUNT}\s*(?:(?:by|for|via)\s+)?([^.\n]*)`,
  "i",
);
const CITY_DATE_LINE = /^\d{1,2}[-/ ][A-Za-z]{3}[-/ ]\d{2,4}\b|^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/;

function cityDescriptionLine(text: string): string {
  for (const line of text.split("\n").filter(Boolean)) {
    if (CITY_DATE_LINE.test(line)) continue;
    if (["Tk.", "A/C", "Balance"].some((k) => line.includes(k)) || line.toLowerCase().includes("rate")) continue;
    return line;
  }
  return "Transfer";
}

const cityBank: BankParser = {
  institution: "City Bank",
  wallet: false,
  senderIds: ["CityBank", "City Bank", "Citytouch", "CityBankPLC"],
  parse(text) {
    let m: RegExpExecArray | null;
    if ((m = CITY_SENTENCE.exec(text))) {
      const [, amount, dir, account, rest] = m;
      const direction: Direction = (dir ?? "").toLowerCase().startsWith("credited") ? "credit" : "debit";
      return txn("City Bank", direction, amount ?? "", (rest ?? "").trim() || "Transfer", account ?? null);
    }
    if ((m = CITY_LINE.exec(text))) {
      const [, amount, action] = m;
      const a = (action ?? "").toLowerCase();
      return txn(
        "City Bank",
        a === "deposit" ? "credit" : "debit",
        amount ?? "",
        cityDescriptionLine(text),
        groupOrNull(new RegExp(CITY_ACCOUNT, "i"), text),
        { card: a === "purchased" },
      );
    }
    return null;
  },
};

// ---- City Bank AMEX ---------------------------------------------------------

const MONEY = String.raw`(?:Tk\.?|BDT)\s*${AMOUNT}`;
const AMEX_CARD_NO = /CARD\s+NO:?\s*([\d*]+)/i;
const AMEX_PURCHASE = new RegExp(
  String.raw`${MONEY}\s+purchased\s+at\s+(.+?)(?:\s+on\s+\d{1,2}-[a-z]{3}-\d{2,4}\.?)?\s*(?:\n|\bCARD\b|$)`,
  "i",
);
const AMEX_PAYMENT = new RegExp(String.raw`${MONEY}\s+payment\s+received|Payment\s+of\s+${MONEY}\s+received`, "i");

const cityAmex: BankParser = {
  institution: "City AMEX",
  wallet: false,
  senderIds: ["CityAMEX", "AMEX", "City AMEX"],
  parse(text) {
    const card = groupOrNull(AMEX_CARD_NO, text);
    let m: RegExpExecArray | null;
    if ((m = AMEX_PURCHASE.exec(text))) {
      return txn("City AMEX", "debit", m[1] ?? "", m[2] ?? "", card, { card: true });
    }
    if ((m = AMEX_PAYMENT.exec(text))) {
      return txn("City AMEX", "credit", m[1] ?? m[2] ?? "", "Card payment", card, { card: true });
    }
    return null;
  },
};

// ---- Al-Arafah Islami Bank --------------------------------------------------

const AIBL_ACCOUNT_TXN = new RegExp(
  String.raw`A/C\s+([\d*]+)\s+(?:has\s+been\s+)?(Credited|Debited)\s+(?:by\s+)?BDT\s*${AMOUNT}`,
  "i",
);
const AIBL_TRANSFER = new RegExp(
  String.raw`Tk\.?\s*${AMOUNT}\s+has\s+been\s+Transf?err?ed\s+(from|to)\s+A/C:?\s*([\d*]+)`,
  "i",
);

const aibl: BankParser = {
  institution: "AIBL",
  wallet: false,
  senderIds: ["AIBL", "AlArafah", "AIBLPLC"],
  parse(text) {
    let m: RegExpExecArray | null;
    if ((m = AIBL_ACCOUNT_TXN.exec(text))) {
      const [, account, dir, amount] = m;
      const ref = groupOrNull(/Ref:\s*(\S+?)\.?(?:\s|$)/i, text);
      return txn(
        "AIBL",
        dir?.toLowerCase() === "credited" ? "credit" : "debit",
        amount ?? "",
        ref ? `Ref: ${ref}` : "Transfer",
        account ?? null,
        { reference: ref },
      );
    }
    if ((m = AIBL_TRANSFER.exec(text))) {
      const [, amount, dir, account] = m;
      return txn("AIBL", dir?.toLowerCase() === "to" ? "credit" : "debit", amount ?? "", "Transfer", account ?? null);
    }
    return null;
  },
};

// ---- Midland Bank -----------------------------------------------------------

const MDB_CARD = String.raw`Card#?\s*([\d*]+)`;
const MDB_CARD_USE = new RegExp(String.raw`MDB\s+Visa\s+${MDB_CARD}\s+for\s+BDT\s*${AMOUNT}\s+at\s+(.+?)\s+on\b`, "i");
const MDB_PURCHASE = new RegExp(String.raw`Purchase\s+txn\s+BDT\s*${AMOUNT}\s+from\s+(.+?)\.\s*${MDB_CARD}`, "is");
const MDB_PAYMENT = new RegExp(String.raw`BDT\s*${AMOUNT}\s+has\s+been\s+credited\s+to\s+your\s+${MDB_CARD}`, "i");
const MDB_BRAND = /\bMDB\b|Midland/i;

const midland: BankParser = {
  institution: "Midland Bank",
  wallet: false,
  senderIds: ["MDB", "Midland", "MidlandBank"],
  parse(text) {
    let m: RegExpExecArray | null;
    if ((m = MDB_CARD_USE.exec(text))) {
      const [, card, amount, merchant] = m;
      return txn("Midland Bank", "debit", amount ?? "", merchant ?? "", card ?? null, { card: true });
    }
    // "Purchase txn" is shared with EBL, so only claim it when the SMS names Midland.
    if (MDB_BRAND.test(text) && (m = MDB_PURCHASE.exec(text))) {
      const [, amount, merchant, card] = m;
      return txn("Midland Bank", "debit", amount ?? "", merchant ?? "", card ?? null, { card: true });
    }
    if ((m = MDB_PAYMENT.exec(text))) {
      const [, amount, card] = m;
      return txn("Midland Bank", "credit", amount ?? "", "Card payment", card ?? null, { card: true });
    }
    return null;
  },
};

/**
 * Order matters when the sender is unknown: more specific layouts come first
 * so a looser pattern further down cannot steal them.
 */
export const PARSERS: readonly BankParser[] = [nagad, bkash, cityAmex, midland, ebl, dbbl, aibl, cityBank, pathaoPay];
