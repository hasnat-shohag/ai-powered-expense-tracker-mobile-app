import { describe, it, expect } from "vitest";
import { sms } from "./src/index.js";

const { readSms, maskSms, smsDedupeKey, looksFinancial, institutionForSender } = sms;

// Sanitized bodies (fake or masked numbers) in the layouts the rules cover,
// adapted from bd-trx-parser's MIT-licensed test fixtures.
const F = {
  bkashPayment:
    "Payment Tk 300.00 to SHOPNO-RM12345 successful. Fee Tk 0.00. Balance Tk 1,234.56. TrxID AB12CD34EF at 12/10/2026 13:45",
  bkashSend:
    "Send Money Tk 500.00 to 01912****77 successful. Ref rent. Fee Tk 5.00. Balance Tk 679.56. TrxID MN90OP12QR at 12/10/2026 14:00",
  bkashCashOut: "Cash Out Tk 1,000.00 to 01712****99 successful. Fee Tk 18.50. Balance Tk 2,345.00. TrxID ST34UV56WX",
  bkashReceived:
    "You have received Tk 10,000.00 from 01800****02. Ref family. Fee Tk 0.00. Balance Tk 15,234.56. TrxID EF12GH34IJ",
  bkashBill:
    "Bill successfully paid.\nBiller: DESCO (POSTPAID)\nA/C: 12****78\nAmount: Tk 2,910.00\nFee: Tk 0.00\nTrxID: CD78EF90GH\nBalance: Tk 3,090.00",
  bkashReversed: "Your Send Money Tk 500.00 to 01912****77 has been reversed. Balance Tk 1,000.00. TrxID ZZ12YY34XX",
  bkashPromo: "Get 10% cashback on your next Payment with bKash! T&C apply.",
  nagadPayment: "Payment Successful.\nAmount: Tk 250.00\nMerchant: DEMO STORE\nTxnID: 73QRST90\nBalance: Tk 3,578.17",
  nagadOtp: "Your Nagad verification code is 482910. It expires in 2 minutes.",
  dbblPos: "Dear Customer, your A/C ***1234 debited (POS Purchase) by Tk1,200.50 on 13-Oct-26. C/B Tk10,295.17",
  dbblAtm:
    "Dear Customer, your A/C ***1234 debited (ATM Cash Withdrawal) by Tk5,000.00 on 12-Oct-26 10:22:11. C/B Tk12,345.67",
  eblPurchase:
    "Purchase txn BDT 6,000.00 from GREEN LEAF CAFE DHAKA.Card 422222**2222 on 30-Sep-26 14:22. Your A/C 101***111 Balance BDT 45,000.00",
  eblUsd: "EBL CARDS: Purchase txn USD 15.99 from NETFLIX.COM.Card 411111**1111 on 03-Oct-26.",
  eblOtp: "Your EBL OTP is 123456. Do not share it with anyone.",
  cityLines: "14-Oct-2026\nUSD rate 122.50\nAMAZON WEB SERVICES\nTk. 1,225.00 Purchased\nTk. 99,120.50 Balance\nA/C: 9900***0042",
  cityToBkash: "Tk. 1,000.00 has been debited from your A/C: 9900***0042 for bKash transfer.",
  amex: "Tk. 3,634.00 purchased at RANG BANGLADESH LTD JAMUNA FUT\nCARD NO: 371***999\nBal Tk. 1,20,000.00",
  midland:
    "Thanks for using MDB Visa Card# 455555*5555 for BDT 1,050.00 at APON FAMILY MART on 11-Oct-2026 18:30. Balance is BDT 23,456.00",
  pathao: "Paid to Pathao Food.\nAmount BDT 938.00 Fee BDT 0.00\nBalance BDT 1,062.00\nTxn ID: PP12345678",
  aibl: "Your A/C 100200****300 has been Debited by BDT 2,750.00 on 12-OCT-26. Ref: FT26285ABCD. Balance: BDT 45,678.90",
};

function txnOf(sender: string, body: string) {
  const r = readSms(sender, body);
  if (r.status !== "transaction") throw new Error(`expected a transaction, got ${r.status}`);
  return r;
}

describe("readSms", () => {
  it("reads a bKash merchant payment as an expense paid by bKash", () => {
    const r = txnOf("bKash", F.bkashPayment);
    expect(r.institution).toBe("bKash");
    expect(r.kind).toBe("expense");
    expect(r.paymentMethod).toBe("bKash");
    expect(r.txn).toMatchObject({ amount: 300, direction: "debit", description: "Payment to SHOPNO", reference: "AB12CD34EF" });
  });

  it("treats send money as an expense, cash out as a transfer, money in as income", () => {
    expect(txnOf("bKash", F.bkashSend).kind).toBe("expense");
    expect(txnOf("bKash", F.bkashCashOut).kind).toBe("transfer");
    expect(txnOf("bKash", F.bkashReceived).kind).toBe("income");
    expect(txnOf("bKash", F.bkashReversed).kind).toBe("income");
  });

  it("reads multi-line layouts (bKash bill, Nagad payment, City Bank lines)", () => {
    expect(txnOf("bKash", F.bkashBill).txn).toMatchObject({ amount: 2910, description: "Bill: DESCO (POSTPAID)" });
    const n = txnOf("NAGAD", F.nagadPayment);
    expect(n.txn).toMatchObject({ amount: 250, description: "Payment to DEMO STORE", reference: "73QRST90" });
    expect(n.paymentMethod).toBe("Nagad");
    const c = txnOf("CityBank", F.cityLines);
    expect(c.txn).toMatchObject({ amount: 1225, description: "AMAZON WEB SERVICES" });
    expect(c.paymentMethod).toBe("Card");
  });

  it("reads bank and card alerts with the right payment method and currency", () => {
    expect(txnOf("DBBL", F.dbblPos)).toMatchObject({ kind: "expense", paymentMethod: "Card" });
    expect(txnOf("16216", F.dbblAtm).kind).toBe("transfer");
    expect(txnOf("EBL", F.eblPurchase).txn).toMatchObject({ amount: 6000, description: "GREEN LEAF CAFE DHAKA", card: true });
    expect(txnOf("EBL", F.eblUsd).txn).toMatchObject({ amount: 15.99, currency: "USD" });
    expect(txnOf("AMEX", F.amex).txn).toMatchObject({ amount: 3634, description: "RANG BANGLADESH LTD JAMUNA FUT" });
    expect(txnOf("MDB", F.midland).txn).toMatchObject({ amount: 1050, description: "APON FAMILY MART" });
    expect(txnOf("PathaoPay", F.pathao).txn).toMatchObject({ amount: 938, reference: "PP12345678" });
    expect(txnOf("AIBL", F.aibl).txn).toMatchObject({ amount: 2750, direction: "debit" });
  });

  it("marks a bank-to-bKash top-up as a transfer", () => {
    expect(txnOf("CityBank", F.cityToBkash).kind).toBe("transfer");
  });

  it("finds the institution from the body when the sender is unknown", () => {
    expect(txnOf("+8801700000000", F.nagadPayment).institution).toBe("Nagad");
    expect(txnOf("", F.dbblPos).institution).toBe("DBBL");
  });

  it("ignores OTPs and promotions", () => {
    expect(readSms("NAGAD", F.nagadOtp)).toEqual({ status: "ignored", reason: "otp" });
    expect(readSms("EBL", F.eblOtp)).toEqual({ status: "ignored", reason: "otp" });
    expect(readSms("bKash", F.bkashPromo)).toEqual({ status: "ignored", reason: "promo" });
    expect(readSms("GP", "Your internet pack expires tomorrow. Dial *121#")).toEqual({ status: "ignored", reason: "no_money" });
  });

  it("does not mistake a share-your-OTP warning in a real alert for an OTP", () => {
    const body = `${F.bkashPayment} Never share your OTP or PIN with anyone.`;
    expect(readSms("bKash", body).status).toBe("transaction");
  });

  it("flags a money message no rule can read as unreadable", () => {
    expect(readSms("bKash", "Tk 120 debited for Robi recharge at 10:15.")).toEqual({
      status: "unreadable",
      institution: "bKash",
      knownSender: true,
    });
    expect(readSms("SomeBank", "Your card was debited BDT 450.00 at KFC Gulshan.")).toMatchObject({
      status: "unreadable",
      knownSender: false,
    });
  });

  it("reads Bangla digits", () => {
    const r = txnOf("bKash", "Payment Tk ৩০০.০০ to SHOPNO successful. TrxID AB12CD34EF");
    expect(r.txn.amount).toBe(300);
  });
});

describe("helpers", () => {
  it("maps sender masks case- and punctuation-insensitively", () => {
    expect(institutionForSender("BKASH")).toBe("bKash");
    expect(institutionForSender("City Bank")).toBe("City Bank");
    expect(institutionForSender("Mom")).toBeNull();
  });

  it("looksFinancial needs both an amount and a money word", () => {
    expect(looksFinancial(F.bkashPayment)).toBe(true);
    expect(looksFinancial("Meet at 5? Bring Tk")).toBe(false);
    expect(looksFinancial("৳ ৫০০ খরচ হয়েছে")).toBe(true);
    // Midland card alerts carry no other money word; dropping them here hid every one.
    expect(looksFinancial(F.midland)).toBe(true);
  });

  it("masks balances and long numbers but keeps the transaction id", () => {
    const m = maskSms("Send Money Tk 500.00 to 01912345677 successful. Balance Tk 679.56. TrxID MN90OP12QR");
    expect(m).toContain("********677");
    expect(m).toContain("Balance Tk ***");
    expect(m).toContain("TrxID MN90OP12QR");
    expect(m).toContain("Tk 500.00");
  });

  it("dedupes by transaction id, else by sender, body and minute", () => {
    const r = readSms("bKash", F.bkashPayment);
    expect(smsDedupeKey("bKash", F.bkashPayment, 0, r)).toBe("bkash:ab12cd34ef");
    const a = smsDedupeKey("DBBL", F.dbblPos, 60_000 * 10 + 5);
    const b = smsDedupeKey("dbbl", F.dbblPos, 60_000 * 10 + 50_000);
    const c = smsDedupeKey("DBBL", F.dbblPos, 60_000 * 11);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
