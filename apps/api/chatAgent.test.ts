import { describe, it, expect, beforeEach, vi } from "vitest";

// Fake DB: every awaited query resolves the next queued result set.
const h = vi.hoisted(() => {
  const queue: unknown[] = [];
  const chain: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
          Promise.resolve(queue.shift() ?? []).then(resolve, reject);
      }
      return () => chain;
    },
    apply() {
      return chain;
    },
  });
  return { queue, db: { select: () => chain } };
});
vi.mock("./lib/db.js", () => ({ getDb: () => h.db }));

const { runChatAgent, FALLBACK_REPLY, LlmCallError } = await import("./lib/chatAgent.js");
type Llm = Parameters<typeof runChatAgent>[0]["llm"];
type Msgs = Parameters<Llm>[0];

const range = {
  from: new Date("2026-12-01T00:00:00+06:00"),
  to: new Date("2027-01-01T00:00:00+06:00"),
};
const base = {
  ownerId: "user_abc",
  tz: "Asia/Dhaka",
  range,
  messages: [{ role: "user" as const, content: "How much did I spend?" }],
};

const call = (name: string, args: unknown, id = `c_${name}`) => ({
  id,
  name,
  arguments: typeof args === "string" ? args : JSON.stringify(args),
});
const toolMessages = (msgs: Msgs) =>
  msgs.filter((m): m is Extract<Msgs[number], { role: "tool" }> => m.role === "tool");

beforeEach(() => {
  h.queue.length = 0;
});

describe("runChatAgent", () => {
  it("(a) runs a tool call, then returns the final answer with one metric block", async () => {
    h.queue.push([{ total: "1200.50", count: 3 }]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("totalSpend", {})] })
      .mockResolvedValueOnce({ content: "You spent 1,200.50 BDT.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.reply).toBe("You spent 1,200.50 BDT.");
    expect(out.blocks).toEqual([
      { type: "metric", label: "Total spend", value: 1200.5, currency: "BDT", deltaPct: null },
    ]);
    const second = llm.mock.calls[1]![0];
    const tool = toolMessages(second)[0]!;
    expect(tool.tool_call_id).toBe("c_totalSpend");
    expect(JSON.parse(tool.content)).toMatchObject({ total: 1200.5, count: 3 });
    // The assistant tool-call turn is echoed back before the tool result.
    expect(second.some((m) => m.role === "assistant" && "tool_calls" in m)).toBe(true);
  });

  it("(b) a model that keeps calling tools is bounded: round 4 gets tool_choice none, then the fallback", async () => {
    for (let i = 0; i < 4; i++) h.queue.push([{ total: "10", count: 1 }]);
    const llm = vi.fn<Llm>(async () => ({ content: "", toolCalls: [call("totalSpend", {})] }));

    const out = await runChatAgent({ ...base, llm });

    expect(llm).toHaveBeenCalledTimes(4);
    expect(llm.mock.calls.map((c) => c[2]?.toolChoice)).toEqual(["auto", "auto", "auto", "none"]);
    expect(out.reply).toBe(FALLBACK_REPLY);
    expect(out.reply).toBe("I couldn't finish that. Try a narrower question.");
    // Tools ran in rounds 1-3 only; the round-4 call is not executed.
    expect(out.blocks).toHaveLength(3);
    expect(h.queue).toHaveLength(1);
  });

  it("the final no-tool round answers from the results it already has", async () => {
    for (let i = 0; i < 3; i++) h.queue.push([{ total: "10", count: 1 }]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("totalSpend", {}, "c1")] })
      .mockResolvedValueOnce({ content: "", toolCalls: [call("totalSpend", {}, "c2")] })
      .mockResolvedValueOnce({ content: "", toolCalls: [call("totalSpend", {}, "c3")] })
      .mockResolvedValueOnce({ content: "You spent 30 BDT.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.reply).toBe("You spent 30 BDT.");
    expect(out.blocks).toHaveLength(3);
    // Every executed tool result was in front of the model on the last call.
    const last = llm.mock.calls[3]!;
    expect(last[2]).toEqual({ toolChoice: "none" });
    expect(toolMessages(last[0]).map((t) => t.tool_call_id)).toEqual(["c1", "c2", "c3"]);
  });

  it("a failed final round returns the fallback with the blocks so far, not an error", async () => {
    for (let i = 0; i < 3; i++) h.queue.push([{ total: "10", count: 1 }]);
    const llm = vi.fn<Llm>(async (_m, _t, opts) => {
      if (opts?.toolChoice === "none") throw new Error("LLM request timed out after 12000ms");
      return { content: "", toolCalls: [call("totalSpend", {})] };
    });
    const out = await runChatAgent({ ...base, llm });
    expect(out).toMatchObject({ reply: FALLBACK_REPLY });
    expect(out.blocks).toHaveLength(3);
  });

  it("(c) an unknown tool name goes back to the model as a tool error, not a throw", async () => {
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("dropTables", {})] })
      .mockResolvedValueOnce({ content: "I can't do that.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.reply).toBe("I can't do that.");
    expect(out.blocks).toEqual([]);
    const tool = toolMessages(llm.mock.calls[1]![0])[0]!;
    expect(JSON.parse(tool.content)).toMatchObject({ error: "unknown_tool" });
  });

  it("malformed or invalid tool arguments go back as a tool error", async () => {
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [call("totalSpend", "{not json", "c1"), call("breakdown", { by: "planet" }, "c2")],
      })
      .mockResolvedValueOnce({ content: "Sorry.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.reply).toBe("Sorry.");
    const tools = toolMessages(llm.mock.calls[1]![0]);
    expect(tools.map((t) => t.tool_call_id)).toEqual(["c1", "c2"]);
    for (const t of tools) expect(JSON.parse(t.content)).toMatchObject({ error: "invalid_arguments" });
  });

  it("(d) an empty range gives a total of 0 and the reply text comes from the model", async () => {
    h.queue.push([{ total: null, count: 0 }]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("totalSpend", {})] })
      .mockResolvedValueOnce({ content: "There is no spending in this range.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.reply).toBe("There is no spending in this range.");
    expect(out.blocks).toEqual([
      { type: "metric", label: "Total spend", value: 0, currency: "BDT", deltaPct: null },
    ]);
    expect(JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content)).toMatchObject({
      total: 0,
      count: 0,
    });
  });

  it("a tool window outside the range returns zero without querying", async () => {
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [call("totalSpend", { from: "2020-01-01T00:00:00Z", to: "2020-02-01T00:00:00Z" })],
      })
      .mockResolvedValueOnce({ content: "Nothing then.", toolCalls: [] });
    h.queue.push([{ total: "999", count: 9 }]); // must stay unused

    const out = await runChatAgent({ ...base, llm });
    expect(out.blocks[0]).toMatchObject({ type: "metric", value: 0 });
    expect(h.queue).toHaveLength(1);
    // Distinguishable from "no spending": the model is told the window was outside.
    expect(JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content)).toMatchObject({
      total: 0,
      clamped: true,
      outsideRange: true,
    });
  });

  it("comparePeriods on this month vs last month returns real totals for both (look-back window)", async () => {
    h.queue.push([{ total: "500", count: 4 }], [{ total: "400", count: 3 }]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          call("comparePeriods", {
            aFrom: "2026-12-01T00:00:00+06:00",
            aTo: "2027-01-01T00:00:00+06:00",
            bFrom: "2026-11-01T00:00:00+06:00",
            bTo: "2026-12-01T00:00:00+06:00",
          }),
        ],
      })
      .mockResolvedValueOnce({ content: "Up 25 percent.", toolCalls: [] });

    await runChatAgent({ ...base, llm });
    const result = JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content);
    expect(result.a).toMatchObject({ total: 500 });
    expect(result.a).not.toHaveProperty("clamped");
    expect(result.b).toMatchObject({ total: 400, from: "2026-10-31T18:00:00.000Z", to: "2026-11-30T18:00:00.000Z" });
    expect(result.b).not.toHaveProperty("clamped");
    expect(result.b).not.toHaveProperty("outsideRange");
    expect(result.deltaPct).toBe(25);
  });

  it("comparePeriods still flags a baseline older than one range-length window back", async () => {
    h.queue.push([{ total: "500", count: 4 }]); // only period A is queried
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          call("comparePeriods", {
            aFrom: "2026-12-01T00:00:00+06:00",
            aTo: "2027-01-01T00:00:00+06:00",
            bFrom: "2026-09-01T00:00:00+06:00",
            bTo: "2026-10-01T00:00:00+06:00",
          }),
        ],
      })
      .mockResolvedValueOnce({ content: "September is outside the range.", toolCalls: [] });

    await runChatAgent({ ...base, llm });
    const result = JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content);
    expect(result.a).toMatchObject({ total: 500 });
    expect(result.b).toMatchObject({ total: 0, clamped: true, outsideRange: true });
    expect(result.deltaPct).toBeNull();
  });

  it("flags a window that was only narrowed as clamped, not outside", async () => {
    h.queue.push([{ total: "5", count: 1 }]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [call("totalSpend", { from: "2026-11-15T00:00:00Z", to: "2026-12-10T00:00:00Z" })],
      })
      .mockResolvedValueOnce({ content: "ok", toolCalls: [] });
    await runChatAgent({ ...base, llm });
    const result = JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content);
    expect(result).toMatchObject({ total: 5, clamped: true });
    expect(result).not.toHaveProperty("outsideRange");
  });

  it("time-key breakdowns come out chronological, newest buckets kept, with a truncated flag", async () => {
    // DB returns newest-first (order by key desc), one extra row past the cap of 24.
    const months = Array.from({ length: 25 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11 - i, 1));
      return { key: d.toISOString().slice(0, 7), total: String(100 + i) };
    });
    h.queue.push(months);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("breakdown", { by: "month" })] })
      .mockResolvedValueOnce({ content: "ok", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });
    const bars = out.blocks[0] as Extract<(typeof out.blocks)[number], { type: "bars" }>;
    expect(bars.items).toHaveLength(24);
    expect(bars.items[0]!.key).toBe("2025-01");
    expect(bars.items[23]!.key).toBe("2026-12");
    const keys = bars.items.map((i) => i.key);
    expect(keys).toEqual([...keys].sort());
    expect(JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content)).toMatchObject({ truncated: true });
  });

  it("a short time breakdown is chronological and not truncated", async () => {
    h.queue.push([
      { key: "2026-12", total: "50" },
      { key: "2026-10", total: "900" },
      { key: "2026-11", total: "10" },
    ]);
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: [call("breakdown", { by: "month" })] })
      .mockResolvedValueOnce({ content: "ok", toolCalls: [] });
    const out = await runChatAgent({ ...base, llm });
    const bars = out.blocks[0] as Extract<(typeof out.blocks)[number], { type: "bars" }>;
    expect(bars.items.map((i) => i.key)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(JSON.parse(toolMessages(llm.mock.calls[1]![0])[0]!.content)).toMatchObject({ truncated: false });
  });

  it("maps breakdown to bars, top/search to expenses, compare to a metric with deltaPct", async () => {
    const row = {
      id: "018f0000-0000-7000-8000-000000000001",
      ownerId: "user_abc",
      groupId: "018f0000-0000-7000-8000-000000000099",
      amount: "450.00",
      currency: "BDT",
      category: "Food",
      note: "Lunch",
      paymentMethod: null,
      source: "text",
      rawInput: "lunch 450",
      receiptKey: null,
      spentAt: new Date("2026-12-05T06:00:00Z"),
      createdAt: new Date("2026-12-05T06:00:00Z"),
      updatedAt: new Date("2026-12-05T06:00:00Z"),
      deletedAt: null,
    };
    h.queue.push(
      [
        { key: "Transport", total: "100" },
        { key: "Food", total: "900" },
      ],
      [row],
      [row],
      [{ total: "150", count: 2 }],
      [{ total: "100", count: 1 }],
    );
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          call("breakdown", { by: "category" }),
          call("topExpenses", { limit: 3 }),
          call("searchExpenses", { query: "lunch" }),
          call("comparePeriods", {
            aFrom: "2026-12-16T00:00:00+06:00",
            aTo: "2027-01-01T00:00:00+06:00",
            bFrom: "2026-12-01T00:00:00+06:00",
            bTo: "2026-12-16T00:00:00+06:00",
          }),
        ],
      })
      .mockResolvedValueOnce({ content: "Done.", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });

    expect(out.blocks.map((b) => b.type)).toEqual(["bars", "expenses", "expenses", "metric"]);
    const bars = out.blocks[0] as Extract<(typeof out.blocks)[number], { type: "bars" }>;
    expect(bars.items).toEqual([
      { key: "Food", total: 900 },
      { key: "Transport", total: 100 },
    ]);
    const ex = out.blocks[1] as Extract<(typeof out.blocks)[number], { type: "expenses" }>;
    expect(ex.items[0]).toMatchObject({ id: row.id, amount: 450, note: "Lunch" });
    expect(ex.items[0]).not.toHaveProperty("ownerId");
    expect(out.blocks[3]).toMatchObject({ type: "metric", value: 150, deltaPct: 50 });
  });

  it("caps the blocks in one response at 6", async () => {
    for (let i = 0; i < 8; i++) h.queue.push([{ total: "1", count: 1 }]);
    const four = Array.from({ length: 4 }, (_, i) => call("totalSpend", {}, `c${i}`));
    const llm = vi
      .fn<Llm>()
      .mockResolvedValueOnce({ content: "", toolCalls: four })
      .mockResolvedValueOnce({ content: "", toolCalls: four })
      .mockResolvedValueOnce({ content: "ok", toolCalls: [] });

    const out = await runChatAgent({ ...base, llm });
    expect(out.blocks).toHaveLength(6);
  });

  it("puts today, the timezone, the range and the rules in the system prompt", async () => {
    const llm = vi.fn<Llm>(async () => ({ content: "ok", toolCalls: [] }));
    await runChatAgent({ ...base, llm, now: new Date("2026-12-22T20:00:00Z") });

    const [msgs, tools] = llm.mock.calls[0]!;
    const system = msgs[0]!;
    expect(system.role).toBe("system");
    const text = String(system.content);
    expect(text).toContain("2026-12-23"); // 20:00Z is the next day in Dhaka
    expect(text).toContain("Asia/Dhaka");
    expect(text).toContain(range.from.toISOString());
    expect(text).toContain("BDT");
    expect(text).toMatch(/only from tool results/i);
    expect(text).toContain(
      "If a requested period falls outside the selected range, say so and suggest widening the range.",
    );
    expect(msgs[1]).toEqual(base.messages[0]);
    expect(tools.map((t) => t.function.name).sort()).toEqual(
      ["breakdown", "comparePeriods", "searchExpenses", "topExpenses", "totalSpend"].sort(),
    );
  });

  it("wraps LLM failures in LlmCallError", async () => {
    const llm = vi.fn<Llm>(async () => {
      throw new Error("LLM HTTP 500");
    });
    await expect(runChatAgent({ ...base, llm })).rejects.toBeInstanceOf(LlmCallError);
  });
});

describe("runChatAgent with the real LLM client", () => {
  it("maps a provider timeout on the first round to LlmCallError (handler → 502)", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () => reject(init.signal.reason));
          }),
      ),
    );
    const config = { baseUrl: "https://llm.test/v1", apiKey: "sk-x-123456", model: "m", temperature: 0 };
    const llm: Llm = (m, t, o) => chatCompletionWithTools(config, m, t, { ...o, timeoutMs: 20 });
    await expect(runChatAgent({ ...base, llm })).rejects.toBeInstanceOf(LlmCallError);
    vi.unstubAllGlobals();
  });
});
