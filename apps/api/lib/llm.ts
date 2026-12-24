import { z } from "zod";
import { parseResultSchema, type ParseResult } from "@expense/shared";
import { attemptTimeout, PARSE_TIMEOUT_MS } from "./parseBudget.js";

export { PARSE_TIMEOUT_MS };

/** A provider call ran out of time, or the parse budget was spent before it started. */
export class LlmTimeoutError extends Error {
  constructor(message = "LLM request timed out") {
    super(message);
    this.name = "LlmTimeoutError";
  }
}

/** The provider answered with a non-2xx status. `message` holds the scrubbed body. */
export class LlmHttpError extends Error {
  readonly type?: string;
  readonly code?: string;
  readonly param?: string;

  constructor(
    readonly status: number,
    readonly model: string,
    /** Response body, already scrubbed of the API key. */
    body: string,
  ) {
    super(`LLM HTTP ${status}: ${body}`);
    this.name = "LlmHttpError";
    const parsed = safeJson(body);
    const error = parsed.ok ? (parsed.value as { error?: Record<string, unknown> } | null)?.error : undefined;
    const field = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 80) : undefined);
    this.type = field(error?.type);
    this.code = field(error?.code);
    this.param = field(error?.param);
  }
}

/**
 * One log-safe line for a failed call. Leaves out the provider's message, which
 * can quote user content.
 */
export function describeLlmError(err: unknown): string {
  if (!(err instanceof LlmHttpError)) return (err as Error)?.name ?? "error";
  return [
    `status=${err.status}`,
    `model=${err.model}`,
    ...(["type", "code", "param"] as const).filter((k) => err[k]).map((k) => `${k}=${err[k]}`),
  ].join(" ");
}

/** The shared note limit (parsedExpenseSchema / expenseSchema max). */
const NOTE_MAX = 280;

/** Trim + cut an over-long model `note` so one wordy item isn't rejected. */
function capNotes(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((it) => {
    if (!it || typeof it !== "object") return it;
    const note = (it as { note?: unknown }).note;
    if (typeof note !== "string") return it;
    const t = note.trim();
    return t.length > NOTE_MAX ? { ...it, note: t.slice(0, NOTE_MAX).trim() } : it;
  });
}

/**
 * Resolved LLM connection for one call. Produced by `getLlmConfig` in
 * lib/settings.ts (admin-managed key, else env fallback); this module never
 * reads env itself.
 */
export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

/** Admin-tunable parts of the parse prompt. */
export interface PromptOptions {
  /** Canonical categories the model should prefer. */
  categories?: string[];
  /** Extra admin instructions appended to the prompt. */
  promptNotes?: string;
  /** Default currency when the input does not state one. */
  currency?: string;
}

/** A single OpenAI-compatible chat message (text or multimodal content). */
export type ChatContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: ChatContent;
}

/** A tool call the model asked for; `arguments` is raw JSON text (unvalidated). */
export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** OpenAI-compatible function tool definition. */
export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** Messages for a tool-calling conversation (adds tool-call and tool-result turns). */
export type AgentMessage =
  | ChatMessage
  | {
      role: "assistant";
      content: string | null;
      tool_calls: { id: string; type: "function"; function: { name: string; arguments: string } }[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

export interface Completion {
  /** Text reply; "" when the model only called tools. */
  content: string;
  toolCalls: ToolCall[];
}

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string().default("") }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
});

/**
 * System prompt with current time + timezone injected so relative dates
 * ("yesterday", "lunch today") resolve to absolute UTC instants. The model must
 * return a JSON array — one object per line item / product.
 */
export function systemPrompt(nowIso: string, tz: string, opts: PromptOptions = {}): string {
  const currency = opts.currency?.trim() || "BDT";
  const categories = (opts.categories ?? []).map((c) => c.trim()).filter(Boolean);
  const categoryRule =
    categories.length > 0
      ? `Category: Prefer one of: ${categories.join(", ")}; otherwise choose a concise category.`
      : "Choose a concise, sensible category.";
  const notes = opts.promptNotes?.trim();
  return [
    "You extract expenses from user input (typed text, transcribed speech, or a receipt photo).",
    `The current time is ${nowIso} and the user's timezone is ${tz}.`,
    "Resolve any relative date/time to an absolute ISO-8601 UTC instant for `spentAt`.",
    "Return ONLY a JSON array. Each distinct product / line item is its own object.",
    "Each object: { amount:number, currency:string, category:string, note:string (what/where, ≤ 8 words, empty if unknown), paymentMethod:string|null, spentAt:string (ISO-8601 UTC) }.",
    `Default currency to ${currency} when not stated. ${categoryRule} Use null for paymentMethod when not mentioned.`,
    ...(notes ? [`Additional instructions: ${notes}`] : []),
    "No prose, no markdown fences — just the JSON array.",
  ].join("\n");
}

/** Strip ```json fences if the model wrapped its output. */
function stripFences(s: string): string {
  const t = s.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return (m?.[1] ?? t).trim();
}

/**
 * Call the LLM and validate its output against the shared Zod schema, retrying
 * once with a corrective message if the first response fails to parse/validate.
 * Every attempt's timeout is what is left of `deadlineAt` (capped at
 * PARSE_TIMEOUT_MS); with too little left it throws LlmTimeoutError without
 * calling the provider.
 */
export async function parseExpenses(
  config: LlmConfig,
  input: PromptOptions & {
    text?: string;
    imageBase64?: string;
    nowIso: string;
    tz: string;
  },
  budget: { deadlineAt?: number; now?: () => number } = {},
): Promise<ParseResult> {
  const now = budget.now ?? Date.now;
  const deadlineAt = budget.deadlineAt ?? Infinity;
  const userContent: ChatContent = input.imageBase64
    ? [
        { type: "text", text: input.text?.trim() || "Extract every line item from this receipt." },
        {
          type: "image_url",
          image_url: { url: `data:image/jpeg;base64,${input.imageBase64}` },
        },
      ]
    : (input.text ?? "").trim();

  const messages: ChatMessage[] = [
    {
      role: "system",
      content: systemPrompt(input.nowIso, input.tz, {
        categories: input.categories,
        promptNotes: input.promptNotes,
        currency: input.currency,
      }),
    },
    { role: "user", content: userContent },
  ];

  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeoutMs = attemptTimeout(deadlineAt, now());
    if (timeoutMs === null) {
      throw new LlmTimeoutError(
        attempt === 0 ? "Parse budget spent before the call" : `Parse budget spent before the retry: ${lastErr}`,
      );
    }
    const raw = await chatCompletion(config, messages, { timeoutMs });
    const parsed = safeJson(stripFences(raw));
    if (parsed.ok) {
      const validated = parseResultSchema.safeParse(capNotes(parsed.value));
      if (validated.success) return validated.data;
      lastErr = validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } else {
      lastErr = parsed.error;
    }
    // Feed the failure back for a corrective retry.
    messages.push({ role: "assistant", content: raw });
    messages.push({
      role: "user",
      content: `That was not valid. Error: ${lastErr}. Reply with ONLY the corrected JSON array.`,
    });
  }
  throw new Error(`LLM parse failed after retry: ${lastErr}`);
}

/**
 * One OpenAI-compatible chat completion returning text only (parse, admin
 * test). Provider error bodies are scrubbed of the API key before they go into
 * the thrown message, since callers surface that message to clients.
 */
export async function chatCompletion(
  config: LlmConfig,
  messages: ChatMessage[],
  opts: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  // Parse (incl. vision receipts) gets a longer budget than an Ask round.
  const timeoutMs = opts.timeoutMs ?? PARSE_TIMEOUT_MS;
  return (await chatCompletionWithTools(config, messages, [], { ...opts, timeoutMs })).content;
}

/** Per-call timeout for an Ask round (up to 4 sequential calls inside a 60s function). */
export const CHAT_TIMEOUT_MS = 12_000;

export interface CompletionOptions {
  maxTokens?: number;
  /** Abort the provider call after this long (default CHAT_TIMEOUT_MS). */
  timeoutMs?: number;
  /** "none" offers the tools but forbids calling them (forces a text answer). */
  toolChoice?: "auto" | "none";
}

/**
 * Models (by base URL) that take function tools on /chat/completions only with
 * reasoning off, learned from their 400. Kept per warm instance.
 */
const toolsNeedNoReasoning = new Set<string>();

/**
 * One chat completion that may offer `tools`; returns the text plus any tool
 * calls. Same key scrubbing on provider errors as `chatCompletion`.
 *
 * Newer OpenAI reasoning models reject tools here unless `reasoning_effort` is
 * "none", while older models and other providers reject that value or field. So
 * it is sent only after the provider names it in a 400, with one retry inside
 * the same timeout.
 */
export async function chatCompletionWithTools(
  config: LlmConfig,
  messages: AgentMessage[],
  tools: ToolDef[],
  opts: CompletionOptions = {},
): Promise<Completion> {
  const timeoutMs = opts.timeoutMs ?? CHAT_TIMEOUT_MS;
  // One signal covers the request and reading the body.
  const signal = AbortSignal.timeout(timeoutMs);
  const modelKey = `${config.baseUrl}|${config.model}`;
  const send = async (noReasoning: boolean): Promise<z.infer<typeof completionSchema>> => {
    const res = await fetch(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        // Some models (e.g. OpenAI reasoning models) reject an explicit 0 with
        // HTTP 400, so the default is sent by omitting the field.
        ...(config.temperature > 0 ? { temperature: config.temperature } : {}),
        ...(tools.length > 0
          ? { tools, ...(opts.toolChoice ? { tool_choice: opts.toolChoice } : {}) }
          : {}),
        ...(noReasoning ? { reasoning_effort: "none" } : {}),
        ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      }),
    });
    if (!res.ok) {
      throw new LlmHttpError(res.status, config.model, redactSecret(await res.text(), config.apiKey));
    }
    return completionSchema.parse(await res.json());
  };

  let body: z.infer<typeof completionSchema>;
  try {
    const noReasoning = tools.length > 0 && toolsNeedNoReasoning.has(modelKey);
    try {
      body = await send(noReasoning);
    } catch (err) {
      const rejected =
        err instanceof LlmHttpError &&
        err.status === 400 &&
        (err.param === "reasoning_effort" || err.message.includes("reasoning_effort"));
      if (!rejected || noReasoning || tools.length === 0) throw err;
      body = await send(true);
      toolsNeedNoReasoning.add(modelKey);
    }
  } catch (err) {
    const name = (err as Error)?.name;
    if (signal.aborted || name === "TimeoutError" || name === "AbortError") {
      throw new LlmTimeoutError(`LLM request timed out after ${timeoutMs}ms`);
    }
    throw err;
  }
  const message = body.choices[0]!.message;
  return {
    content: message.content ?? "",
    toolCalls: (message.tool_calls ?? []).map((c) => ({
      id: c.id,
      name: c.function.name,
      arguments: c.function.arguments,
    })),
  };
}

/** Replace every occurrence of `secret` in `text` (no-op for an empty secret). */
export function redactSecret(text: string, secret: string): string {
  return secret ? text.split(secret).join("[redacted]") : text;
}

function safeJson(s: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch (e) {
    return { ok: false, error: `invalid JSON: ${String(e)}` };
  }
}
