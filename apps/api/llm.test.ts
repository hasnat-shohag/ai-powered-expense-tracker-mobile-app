import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";

beforeAll(() => {
  process.env.DATABASE_URL = "postgres://u:p@host/db";
  process.env.OPENAI_BASE_URL = "https://llm.example.com/v1";
  process.env.OPENAI_API_KEY = "k";
  process.env.OPENAI_MODEL = "vision-model";
  process.env.API_BEARER_TOKEN = "t";
  process.env.CLERK_SECRET_KEY = "sk_test";
  process.env.R2_ACCOUNT_ID = "acct";
  process.env.R2_BUCKET = "bucket";
  process.env.R2_ACCESS_KEY_ID = "ak";
  process.env.R2_SECRET_ACCESS_KEY = "sk";
});

afterEach(() => vi.restoreAllMocks());

const CONFIG = {
  baseUrl: "https://llm.example.com/v1",
  apiKey: "k-secret-123456",
  model: "vision-model",
  temperature: 0,
};

function mockChat(content: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => content,
  } as unknown as Response;
}

describe("parseExpenses", () => {
  it("parses a valid JSON array on first try", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockChat(
          JSON.stringify([
            { amount: 250, currency: "BDT", category: "food", note: "Cafe", paymentMethod: "cash", spentAt: "2026-09-25T08:00:00Z" },
          ]),
        ),
      ),
    );
    const out = await parseExpenses(CONFIG, { text: "lunch 250", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" });
    expect(out).toHaveLength(1);
    expect(out[0]!.amount).toBe(250);
  });

  it("strips code fences", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockChat('```json\n[{"amount":10,"category":"tea","spentAt":"2026-09-25T08:00:00Z"}]\n```')),
    );
    const out = await parseExpenses(CONFIG, { text: "tea 10", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" });
    expect(out[0]!.category).toBe("tea");
  });

  it("retries once on invalid output then succeeds", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockChat("not json at all"))
      .mockResolvedValueOnce(mockChat('[{"amount":5,"category":"snack","spentAt":"2026-09-25T08:00:00Z"}]'));
    vi.stubGlobal("fetch", fetchMock);
    const out = await parseExpenses(CONFIG, { text: "snack 5", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(out[0]!.amount).toBe(5);
  });

  it("throws after retry still invalid", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    vi.stubGlobal("fetch", vi.fn(async () => mockChat("garbage")));
    await expect(
      parseExpenses(CONFIG, { text: "x", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" }),
    ).rejects.toThrow(/LLM parse failed/);
  });
});

describe("systemPrompt", () => {
  it("asks for note and not merchant", async () => {
    const { systemPrompt } = await import("./lib/llm.js");
    const p = systemPrompt("2026-09-25T09:00:00Z", "Asia/Dhaka");
    expect(p).toContain("note:string");
    expect(p).toContain("≤ 8 words");
    expect(p).not.toContain("merchant");
    expect(p).not.toContain("description");
  });
});

describe("systemPrompt options", () => {
  it("lists canonical categories and appends prompt notes", async () => {
    const { systemPrompt } = await import("./lib/llm.js");
    const p = systemPrompt("2026-09-25T09:00:00Z", "Asia/Dhaka", {
      categories: ["Food", "Transport"],
      promptNotes: "Rickshaw is Transport.",
      currency: "USD",
    });
    expect(p).toContain("Prefer one of: Food, Transport; otherwise choose a concise category.");
    expect(p).toContain("Rickshaw is Transport.");
    expect(p).toContain("Default currency to USD");
  });

  it("falls back to a free category rule with no list", async () => {
    const { systemPrompt } = await import("./lib/llm.js");
    const p = systemPrompt("2026-09-25T09:00:00Z", "Asia/Dhaka");
    expect(p).toContain("Choose a concise, sensible category.");
    expect(p).toContain("Default currency to BDT");
  });
});

describe("chatCompletion", () => {
  it("omits temperature when it is 0 so reasoning models accept the request", async () => {
    const { chatCompletion } = await import("./lib/llm.js");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "ok" } }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await chatCompletion({ ...CONFIG, temperature: 0 }, [{ role: "user", content: "hi" }]);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).not.toHaveProperty("temperature");
  });

  it("sends the config model + temperature and scrubs the key from errors", async () => {
    const { chatCompletion } = await import("./lib/llm.js");
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({}),
      text: async () => `bad key ${CONFIG.apiKey}`,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const err = await chatCompletion({ ...CONFIG, temperature: 0.4 }, [
      { role: "user", content: "hi" },
    ]).catch((e: Error) => e);
    expect(String(err)).not.toContain(CONFIG.apiKey);
    expect(String(err)).toContain("[redacted]");
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toMatchObject({ model: "vision-model", temperature: 0.4 });
  });
});

describe("chatCompletionWithTools", () => {
  it("sends tools and returns tool calls with null content as an empty string", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                { id: "c1", type: "function", function: { name: "totalSpend", arguments: "{}" } },
              ],
            },
          },
        ],
      }),
      text: async () => "",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const tools = [
      {
        type: "function" as const,
        function: { name: "totalSpend", description: "d", parameters: { type: "object", properties: {} } },
      },
    ];
    const out = await chatCompletionWithTools(CONFIG, [{ role: "user", content: "hi" }], tools);
    expect(out).toEqual({ content: "", toolCalls: [{ id: "c1", name: "totalSpend", arguments: "{}" }] });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.tools).toEqual(tools);
  });

  it("scrubs the key from provider errors", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}), text: async () => `oops ${CONFIG.apiKey}` })),
    );
    const err = await chatCompletionWithTools(CONFIG, [{ role: "user", content: "hi" }], []).catch(
      (e: Error) => e,
    );
    expect(String(err)).not.toContain(CONFIG.apiKey);
  });
});

describe("chatCompletionWithTools timeout", () => {
  it("aborts a hung provider call and reports a timeout without the key", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    const fetchMock = vi.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(init.signal.reason));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const err = await chatCompletionWithTools(CONFIG, [{ role: "user", content: "hi" }], [], {
      timeoutMs: 20,
    }).catch((e: Error) => e);
    expect(String(err)).toContain("timed out after 20ms");
    expect(String(err)).not.toContain(CONFIG.apiKey);
    expect((fetchMock.mock.calls[0] as unknown as [string, { signal: AbortSignal }])[1].signal).toBeInstanceOf(
      AbortSignal,
    );
  });

  it("sends tool_choice when given with tools", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: "done" } }] }),
      text: async () => "",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const tools = [
      { type: "function" as const, function: { name: "t", description: "d", parameters: { type: "object" } } },
    ];
    await chatCompletionWithTools(CONFIG, [{ role: "user", content: "hi" }], tools, { toolChoice: "none" });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.tool_choice).toBe("none");
  });
});

describe("parse deadline budget", () => {
  it("attemptTimeout caps at the per-call timeout and shrinks to what is left", async () => {
    const { attemptTimeout, PARSE_TIMEOUT_MS, MIN_ATTEMPT_MS } = await import("./lib/parseBudget.js");
    expect(attemptTimeout(100_000, 0)).toBe(PARSE_TIMEOUT_MS);
    expect(attemptTimeout(20_000, 0)).toBe(20_000);
    expect(attemptTimeout(MIN_ATTEMPT_MS, 0)).toBe(MIN_ATTEMPT_MS);
    expect(attemptTimeout(MIN_ATTEMPT_MS - 1, 0)).toBeNull();
    expect(attemptTimeout(10_000, 20_000)).toBeNull();
  });

  it("the request budget fits inside the 60s function limit", async () => {
    const { PARSE_REQUEST_BUDGET_MS } = await import("./lib/parseBudget.js");
    expect(PARSE_REQUEST_BUDGET_MS).toBeLessThanOrEqual(55_000);
  });

  it("parseExpenses gives each attempt only the remaining budget", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    let t = 0;
    const timeouts: number[] = [];
    const fetchMock = vi.fn(async (_url: string, _init: { signal: AbortSignal }) => {
      t += 30_000; // each provider call takes 30s
      return mockChat("not json");
    });
    vi.stubGlobal("fetch", fetchMock);
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      timeouts.push(ms);
      return realTimeout(ms);
    });
    const err = await parseExpenses(
      CONFIG,
      { text: "x", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" },
      { deadlineAt: 55_000, now: () => t },
    ).catch((e: Error) => e);
    spy.mockRestore();
    expect(timeouts).toEqual([50_000, 25_000]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(err).toBeInstanceOf(Error);
  });

  it("parseExpenses throws a timeout error, without calling the provider, when the budget is spent", async () => {
    const { parseExpenses, LlmTimeoutError } = await import("./lib/llm.js");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const err = await parseExpenses(
      CONFIG,
      { text: "x", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" },
      { deadlineAt: 1_000, now: () => 0 },
    ).catch((e: Error) => e);
    expect(err).toBeInstanceOf(LlmTimeoutError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a provider timeout is an LlmTimeoutError", async () => {
    const { chatCompletionWithTools, LlmTimeoutError } = await import("./lib/llm.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () => reject(init.signal.reason));
          }),
      ),
    );
    const err = await chatCompletionWithTools(CONFIG, [{ role: "user", content: "hi" }], [], { timeoutMs: 10 }).catch(
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(LlmTimeoutError);
  });
});

describe("parseExpenses note length", () => {
  it("truncates a long model note to 280 chars instead of rejecting the item", async () => {
    const { parseExpenses } = await import("./lib/llm.js");
    const long = `  ${"a".repeat(400)}  `;
    const fetchMock = vi.fn(async () =>
      mockChat(JSON.stringify([{ amount: 9, category: "Food", note: long, spentAt: "2026-09-25T08:00:00Z" }])),
    );
    vi.stubGlobal("fetch", fetchMock);
    const out = await parseExpenses(CONFIG, { text: "x", nowIso: "2026-09-25T09:00:00Z", tz: "Asia/Dhaka" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out[0]!.note).toBe("a".repeat(280));
  });
});

describe("reasoning models that reject tools on chat completions", () => {
  const tools = [
    { type: "function" as const, function: { name: "t", description: "d", parameters: { type: "object" } } },
  ];
  const messages = [{ role: "user" as const, content: "hi" }];
  const httpError = (error: Record<string, unknown>) => ({
    ok: false,
    status: 400,
    json: async () => ({ error }),
    text: async () => JSON.stringify({ error }),
  });
  const REJECTED = httpError({
    message:
      "Function tools with reasoning_effort are not supported for this model in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.",
    type: "invalid_request_error",
    param: "reasoning_effort",
    code: null,
  });
  const bodies = (m: ReturnType<typeof vi.fn>) => m.mock.calls.map((c) => JSON.parse(c[1].body));

  it("retries with reasoning_effort none, then remembers it for that model", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    const config = { ...CONFIG, model: "reasoner-a" };
    const fetchMock = vi.fn().mockResolvedValueOnce(REJECTED).mockResolvedValue(mockChat("done"));
    vi.stubGlobal("fetch", fetchMock);

    expect((await chatCompletionWithTools(config, messages, tools)).content).toBe("done");
    expect(bodies(fetchMock)[0]).not.toHaveProperty("reasoning_effort");
    expect(bodies(fetchMock)[1]).toMatchObject({ reasoning_effort: "none", tools });

    await chatCompletionWithTools(config, messages, tools);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(bodies(fetchMock)[2]).toMatchObject({ reasoning_effort: "none" });

    // Calls without tools (parse) keep the model's own reasoning.
    await chatCompletionWithTools(config, messages, []);
    expect(bodies(fetchMock)[3]).not.toHaveProperty("reasoning_effort");
  });

  it("retries only once", async () => {
    const { chatCompletionWithTools } = await import("./lib/llm.js");
    const fetchMock = vi.fn().mockResolvedValue(REJECTED);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      chatCompletionWithTools({ ...CONFIG, model: "reasoner-b" }, messages, tools),
    ).rejects.toThrow(/LLM HTTP 400/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry other 400s, and describes them without the provider message", async () => {
    const { chatCompletionWithTools, describeLlmError } = await import("./lib/llm.js");
    const fetchMock = vi.fn().mockResolvedValue(
      httpError({ message: "private user text", type: "invalid_request_error", param: "temperature", code: "unsupported_value" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const err = await chatCompletionWithTools(CONFIG, messages, tools).catch((e: Error) => e);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const line = describeLlmError(err);
    expect(line).toBe(
      "status=400 model=vision-model type=invalid_request_error code=unsupported_value param=temperature",
    );
    expect(line).not.toContain("private");
  });
});
