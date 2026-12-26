import { describe, expect, it } from "vitest";
import { isPersonalNumber, parseHint, planSms, reviewOutcome, smsBannerLabel, smsToExpense } from "./smsModel";

const AT = Date.parse("2026-12-26T04:30:00.000Z");
const PAYMENT =
  "Payment Tk 300.00 to SHOPNO-RM12345 successful. Fee Tk 0.00. Balance Tk 1,234.56. TrxID AB12CD34EF at 26/12/2026 10:30";

describe("planSms", () => {
  it("queues a rule-read expense for review with a masked body", () => {
    const r = planSms({ sender: "bKash", body: PAYMENT, receivedAt: AT }, { aiFallback: true });
    expect(r).toMatchObject({
      dedupeKey: "bkash:ab12cd34ef",
      kind: "expense",
      status: "pending",
      receivedAt: "2026-12-26T04:30:00.000Z",
      parsed: { amount: 300, description: "Payment to SHOPNO", paymentMethod: "bKash", currency: "BDT" },
    });
    expect(r?.body).toContain("Balance Tk ***");
  });

  it("keeps money in and own transfers only for dedupe", () => {
    const cashOut = "Cash Out Tk 1,000.00 to 01712****99 successful. Fee Tk 18.50. TrxID ST34UV56WX";
    expect(planSms({ sender: "bKash", body: cashOut, receivedAt: AT }, { aiFallback: true })?.status).toBe("skipped");
  });

  it("sends unreadable money messages to the Parse model only when the fallback is on", () => {
    const body = "Tk 120 debited for Robi recharge at 10:15.";
    expect(planSms({ sender: "bKash", body, receivedAt: AT }, { aiFallback: true })?.status).toBe("sent_to_parse");
    expect(planSms({ sender: "bKash", body, receivedAt: AT }, { aiFallback: false })?.status).toBe("unread");
  });

  it("never sends a message from an unknown sender to the Parse model", () => {
    const body = "Your card was debited BDT 450.00 at KFC Gulshan.";
    expect(planSms({ sender: "SomeBank", body, receivedAt: AT }, { aiFallback: true })?.status).toBe("unread");
  });

  it("stores nothing for a personal text no rule can read, even when it mentions money", () => {
    const body = "Bro I sent you Tk 500 for lunch";
    expect(planSms({ sender: "+8801711000000", body, receivedAt: AT }, { aiFallback: true })).toBeNull();
    expect(planSms({ sender: "01711 000000", body, receivedAt: AT }, { aiFallback: false })).toBeNull();
  });

  it("still reads a bank layout texted from a phone number", () => {
    const r = planSms({ sender: "+8801711000000", body: PAYMENT, receivedAt: AT }, { aiFallback: true });
    expect(r).toMatchObject({ kind: "expense", status: "pending" });
  });

  it("stores nothing for OTPs and non-money messages", () => {
    expect(planSms({ sender: "NAGAD", body: "Your Nagad verification code is 482910.", receivedAt: AT }, { aiFallback: true })).toBeNull();
    expect(planSms({ sender: "Mom", body: "Call me when you're free", receivedAt: AT }, { aiFallback: true })).toBeNull();
  });
});

describe("smsToExpense", () => {
  it("builds an sms-source draft row dated when the message arrived", () => {
    const rec = planSms({ sender: "bKash", body: PAYMENT, receivedAt: AT }, { aiFallback: true })!;
    const e = smsToExpense({ ...rec, parsed: rec.parsed! }, { id: "e1", groupId: "g1", now: "2026-12-26T05:00:00.000Z" }, "Groceries");
    expect(e).toMatchObject({
      id: "e1",
      source: "sms",
      amount: 300,
      category: "Groceries",
      note: "Payment to SHOPNO",
      paymentMethod: "bKash",
      spentAt: "2026-12-26T04:30:00.000Z",
    });
  });
});

describe("reviewOutcome", () => {
  it("confirms kept rows and rejects removed ones", () => {
    expect(reviewOutcome({ e1: "s1", e2: "s2", e3: "s3" }, ["e1", "e3"])).toEqual({
      confirmed: [
        { smsId: "s1", expenseId: "e1" },
        { smsId: "s3", expenseId: "e3" },
      ],
      rejected: ["s2"],
    });
  });
});

describe("labels", () => {
  it("words the banner and the parse hint", () => {
    expect(smsBannerLabel(1)).toBe("1 expense from messages");
    expect(smsBannerLabel(3)).toBe("3 expenses from messages");
    expect(parseHint("X")).toMatch(/^Bank or mobile wallet SMS\./);
  });
});

describe("isPersonalNumber", () => {
  it("tells phone numbers from bank names and short codes", () => {
    expect(isPersonalNumber("+8801711000000")).toBe(true);
    expect(isPersonalNumber("01711-000000")).toBe(true);
    expect(isPersonalNumber("16216")).toBe(false);
    expect(isPersonalNumber("bKash")).toBe(false);
    expect(isPersonalNumber("Shared")).toBe(false);
  });
});
