import { z } from "zod";
import { parseResultSchema, type ParseResult } from "@expense/shared";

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
 */
export async function parseExpenses(
  config: LlmConfig,
  input: PromptOptions & {
    text?: string;
    imageBase64?: string;
    nowIso: string;
    tz: string;
  },
): Promise<ParseResult> {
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
    const raw = await chatCompletion(config, messages);
    const parsed = safeJson(stripFences(raw));
    if (parsed.ok) {
      const validated = parseResultSchema.safeParse(parsed.value);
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

/** Per-call timeouts. Ask makes up to 4 sequential calls inside a 60s function. */
export const CHAT_TIMEOUT_MS = 12_000;
export const PARSE_TIMEOUT_MS = 50_000;

export interface CompletionOptions {
  maxTokens?: number;
  /** Abort the provider call after this long (default CHAT_TIMEOUT_MS). */
  timeoutMs?: number;
  /** "none" offers the tools but forbids calling them (forces a text answer). */
  toolChoice?: "auto" | "none";
}

/**
 * One chat completion that may offer `tools`; returns the text plus any tool
 * calls. Same key scrubbing on provider errors as `chatCompletion`.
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
  let body: z.infer<typeof completionSchema>;
  try {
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
        temperature: config.temperature,
        ...(tools.length > 0
          ? { tools, ...(opts.toolChoice ? { tool_choice: opts.toolChoice } : {}) }
          : {}),
        ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`LLM HTTP ${res.status}: ${redactSecret(await res.text(), config.apiKey)}`);
    }
    body = completionSchema.parse(await res.json());
  } catch (err) {
    const name = (err as Error)?.name;
    if (signal.aborted || name === "TimeoutError" || name === "AbortError") {
      throw new Error(`LLM request timed out after ${timeoutMs}ms`);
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
