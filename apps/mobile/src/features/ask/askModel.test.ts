import { describe, expect, it } from "vitest";
import type { Period } from "../../filters/period";
import {
  barLabel,
  barShare,
  buildRequest,
  deltaText,
  describeChatError,
  MAX_HISTORY,
  resolveAskRange,
  suggestionsFor,
  type ChatTurn,
} from "./askModel";

// 2026-12-23 10:00 Dhaka.
const NOW = new Date("2026-12-23T04:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

describe("buildRequest", () => {
  it("keeps only the last 20 messages, oldest dropped", () => {
    const msgs: ChatTurn[] = Array.from({ length: 25 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `m${i}`,
    }));
    const r = buildRequest(msgs, { kind: "thisMonth" }, NOW, null);
    expect(r.messages).toHaveLength(MAX_HISTORY);
    expect(r.messages[0]!.content).toBe("m5");
    expect(r.messages[19]!.content).toBe("m24");
  });

  it("trims content, drops empty messages and caps length at 2000", () => {
    const r = buildRequest(
      [
        { role: "user", content: "  hello  " },
        { role: "assistant", content: "   " },
        { role: "user", content: "x".repeat(2500) },
      ],
      { kind: "thisMonth" },
      NOW,
      null,
    );
    expect(r.messages).toEqual([
      { role: "user", content: "hello" },
      { role: "user", content: "x".repeat(2000) },
    ]);
  });

  it("resolves a month period to its Dhaka bounds", () => {
    const r = buildRequest([{ role: "user", content: "q" }], { kind: "thisMonth" }, NOW, null);
    expect(r.range).toEqual({ from: "2026-11-30T18:00:00.000Z", to: "2026-12-31T18:00:00.000Z" });
    expect(r.clamped).toBe(false);
  });
});

describe("resolveAskRange", () => {
  it("all time starts at the Dhaka day of the earliest expense and ends after today", () => {
    // 2026-06-01 01:00 Dhaka = 2026-05-31T19:00Z → Dhaka day 2026-06-01.
    const r = resolveAskRange({ kind: "all" }, NOW, "2026-05-31T19:00:00.000Z");
    expect(r).toEqual({
      from: "2026-05-31T18:00:00.000Z",
      to: "2026-12-23T18:00:00.000Z",
      clamped: false,
    });
  });

  it("all time with no expenses covers just today", () => {
    const r = resolveAskRange({ kind: "all" }, NOW, null);
    expect(r).toEqual({
      from: "2026-12-22T18:00:00.000Z",
      to: "2026-12-23T18:00:00.000Z",
      clamped: false,
    });
  });

  it("all time with a future-dated earliest expense still starts today", () => {
    const r = resolveAskRange({ kind: "all" }, NOW, "2027-03-01T00:00:00.000Z");
    expect(r.from).toBe("2026-12-22T18:00:00.000Z");
  });

  it("clamps all time to the last 400 days by moving from forward", () => {
    const r = resolveAskRange({ kind: "all" }, NOW, "2023-01-15T00:00:00.000Z");
    expect(r.clamped).toBe(true);
    expect(r.to).toBe("2026-12-23T18:00:00.000Z");
    expect(Date.parse(r.to) - Date.parse(r.from)).toBe(400 * DAY);
  });

  it("clamps an over-long custom range too, and leaves a year alone", () => {
    const custom: Period = { kind: "custom", from: "2024-01-01", to: "2026-12-01" };
    const c = resolveAskRange(custom, NOW, null);
    expect(c.clamped).toBe(true);
    expect(c.to).toBe("2026-12-01T18:00:00.000Z");
    expect(Date.parse(c.to) - Date.parse(c.from)).toBe(400 * DAY);

    const y = resolveAskRange({ kind: "thisYear" }, NOW, null);
    expect(y.clamped).toBe(false);
    expect(y.from).toBe("2025-12-31T18:00:00.000Z");
  });
});

describe("describeChatError", () => {
  it("maps offline (status 0) to a retryable connection message", () => {
    expect(describeChatError({ status: 0, body: null })).toEqual({
      kind: "offline",
      message: "Ask needs a connection",
      retryable: true,
    });
  });

  it("maps the daily limit", () => {
    const e = describeChatError({ status: 429, body: { error: "ask_limit" } });
    expect(e.message).toBe("You've reached today's limit of 30 questions. Try again tomorrow.");
    expect(e.retryable).toBe(false);
  });

  it("maps llm_not_configured", () => {
    const e = describeChatError({ status: 503, body: { error: "llm_not_configured" } });
    expect(e.message).toBe("AI is not set up yet. An admin can add a key in Profile → Admin.");
    expect(e.retryable).toBe(false);
  });

  it("maps ask_disabled", () => {
    expect(describeChatError({ status: 403, body: { error: "ask_disabled" } })).toEqual({
      kind: "disabled",
      message: "Ask is turned off.",
      retryable: false,
    });
  });

  it("maps 502, 500, other 403s and non-API errors to a generic retryable failure", () => {
    for (const err of [
      { status: 502, body: { error: "llm_failed" } },
      { status: 500, body: null },
      { status: 403, body: { error: "forbidden" } },
      new Error("zod"),
      null,
    ]) {
      expect(describeChatError(err)).toEqual({
        kind: "failed",
        message: "Something went wrong. Try again.",
        retryable: true,
      });
    }
  });

  it("maps a rejected session without offering retry", () => {
    expect(describeChatError({ status: 401 }).retryable).toBe(false);
  });
});

describe("suggestionsFor", () => {
  const compare = (p: Period) => suggestionsFor(p)[1];

  it("always returns four suggestions", () => {
    for (const p of [{ kind: "thisMonth" }, { kind: "all" }, { kind: "last7" }] as Period[]) {
      expect(suggestionsFor(p)).toHaveLength(4);
    }
    expect(suggestionsFor({ kind: "thisMonth" })).toEqual([
      "Where did most money go?",
      "Compare with last month",
      "Biggest expenses",
      "How much on food?",
    ]);
  });

  it("words the comparison for each period", () => {
    expect(compare({ kind: "lastMonth" })).toBe("Compare with the month before");
    expect(compare({ kind: "month", year: 2026, month: 3 })).toBe("Compare with the month before");
    expect(compare({ kind: "thisYear" })).toBe("Compare with last year");
    expect(compare({ kind: "year", year: 2025 })).toBe("Compare with the year before");
    expect(compare({ kind: "last7" })).toBe("Compare with the previous period");
    expect(compare({ kind: "last30" })).toBe("Compare with the previous period");
    expect(compare({ kind: "last90" })).toBe("Compare with the previous period");
    expect(compare({ kind: "custom", from: "2026-12-01", to: "2026-12-10" })).toBe(
      "Compare with the previous period",
    );
    expect(compare({ kind: "all" })).toBe("Show spending by month");
  });
});

describe("block labels", () => {
  it("labels time keys, payment and empty keys", () => {
    expect(barLabel("By month", "2026-12")).toBe("Dec 2026");
    expect(barLabel("By day", "2026-12-05")).toBe("5 Dec");
    expect(barLabel("By week", "2026-11-30")).toBe("Week of 30 Nov");
    expect(barLabel("By payment method", "unknown")).toBe("Not set");
    expect(barLabel("By category", "")).toBe("Uncategorized");
    expect(barLabel("By category", "Food")).toBe("Food");
  });

  it("computes bar shares safely", () => {
    expect(barShare(50, 200)).toBe(0.25);
    expect(barShare(10, 0)).toBe(0);
    expect(barShare(-5, 10)).toBe(0);
  });

  it("words deltas with up as negative", () => {
    expect(deltaText(null)).toBeNull();
    expect(deltaText(12.4)).toEqual({ text: "▲ 12% vs the earlier period", tone: "negative" });
    expect(deltaText(-8)).toEqual({ text: "▼ 8% vs the earlier period", tone: "positive" });
    expect(deltaText(0)?.tone).toBe("muted");
  });
});
