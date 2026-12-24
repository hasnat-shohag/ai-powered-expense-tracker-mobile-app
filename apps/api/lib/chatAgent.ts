import type { z } from "zod";
import type { ChatBlock, ChatRequest, ChatResponse, Expense } from "@expense/shared";
import type { AgentMessage, Completion, CompletionOptions, ToolCall, ToolDef } from "./llm.js";
import { describeLlmError } from "./llm.js";
import {
  breakdown,
  breakdownArgs,
  comparePeriods,
  comparePeriodsArgs,
  searchExpenses,
  searchExpensesArgs,
  topExpenses,
  topExpensesArgs,
  totalSpend,
  totalSpendArgs,
  type TimeRange,
} from "./analytics.js";
import { dhakaDay } from "./askUsage.js";

/**
 * The Ask tool-calling loop. The model sees the user's question, the chosen
 * range and five fixed tools (lib/analytics.ts); it never writes SQL. Each
 * tool result goes back to the model as JSON and is also turned into a
 * `ChatBlock` for the client. Bounded: at most 4 model rounds. Rounds 1-3 may
 * call tools; round 4 is offered the tools with tool_choice "none", so the
 * model must answer from the results it has (every tool result is seen).
 * At most 6 tool calls per round and 6 blocks per response.
 */
export const MAX_ROUNDS = 4;
export const MAX_CALLS_PER_ROUND = 6;
export const MAX_BLOCKS = 6;
export const CURRENCY = "BDT";
export const FALLBACK_REPLY = "I couldn't finish that. Try a narrower question.";

/** The model call failed (HTTP, network, bad response). Handler maps it to 502. */
export class LlmCallError extends Error {
  constructor(cause: unknown) {
    super("llm_failed", { cause });
    this.name = "LlmCallError";
  }
}

export type LlmFn = (
  messages: AgentMessage[],
  tools: ToolDef[],
  opts?: Pick<CompletionOptions, "toolChoice">,
) => Promise<Completion>;

export interface ChatAgentContext {
  ownerId: string;
  tz: string;
  range: TimeRange;
  messages: ChatRequest["messages"];
  llm: LlmFn;
  /** Injectable clock for tests. */
  now?: Date;
}

interface ToolOutcome {
  /** JSON-serializable result sent back to the model. */
  result: unknown;
  block: ChatBlock | null;
}

interface Tool<S extends z.ZodTypeAny> {
  def: ToolDef;
  args: S;
  run: (ctx: ChatAgentContext, args: z.output<S>) => Promise<ToolOutcome>;
}

/** A tool with its argument type erased, so all tools fit one lookup table. */
interface AnyTool {
  def: ToolDef;
  args: z.ZodTypeAny;
  run: (ctx: ChatAgentContext, args: unknown) => Promise<ToolOutcome>;
}

/** Typed at definition (run gets the schema's output), erased for dispatch. */
const tool = <S extends z.ZodTypeAny>(t: Tool<S>): AnyTool => t as unknown as AnyTool;

const dateProp = (what: string) => ({
  type: "string",
  description: `${what} (ISO-8601 with offset). Optional; clamped to the selected range.`,
});
const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []): ToolDef => ({
  type: "function",
  function: {
    name,
    description,
    parameters: { type: "object", properties, required, additionalProperties: false },
  },
});

/** Compact expense view for the model (no ids, raw input or receipt keys). */
const forModel = (e: Expense) => ({
  spentAt: e.spentAt,
  amount: e.amount,
  currency: e.currency,
  category: e.category,
  ...(e.note ? { note: e.note } : {}),
  ...(e.paymentMethod ? { paymentMethod: e.paymentMethod } : {}),
});

const BAR_TITLES = {
  category: "By category",
  paymentMethod: "By payment method",
  day: "By day",
  week: "By week",
  month: "By month",
} as const;

const TOOLS: Record<string, AnyTool> = {
  totalSpend: tool({
    def: fn("totalSpend", "Total amount spent and number of expenses, optionally for one category.", {
      from: dateProp("Window start"),
      to: dateProp("Window end, exclusive"),
      category: { type: "string", description: "Exact category name" },
    }),
    args: totalSpendArgs,
    run: async (ctx, a) => {
      const r = await totalSpend(ctx.ownerId, ctx.range, a);
      return {
        result: { ...r, currency: CURRENCY },
        block: {
          type: "metric",
          label: a.category ? `${a.category} spend` : "Total spend",
          value: r.total,
          currency: CURRENCY,
          deltaPct: null,
        },
      };
    },
  }),
  breakdown: tool({
    def: fn(
      "breakdown",
      "Spending grouped by category or payment method (largest first, at most 12 groups), or by local day/week/month (in date order, the most recent 31 days / 26 weeks / 24 months). truncated: true means older or smaller groups were left out, so the items do not add up to the total; use totalSpend for totals.",
      {
        by: { type: "string", enum: ["category", "paymentMethod", "day", "week", "month"] },
        from: dateProp("Window start"),
        to: dateProp("Window end, exclusive"),
      },
      ["by"],
    ),
    args: breakdownArgs,
    run: async (ctx, a) => {
      const r = await breakdown(ctx.ownerId, ctx.range, a, ctx.tz);
      const items = r.items;
      return {
        result: { by: a.by, ...r, currency: CURRENCY },
        block: items.length > 0 ? { type: "bars", title: BAR_TITLES[a.by], items } : null,
      };
    },
  }),
  topExpenses: tool({
    def: fn("topExpenses", "The largest individual expenses, optionally for one category.", {
      limit: { type: "integer", minimum: 1, maximum: 10 },
      category: { type: "string", description: "Exact category name" },
      from: dateProp("Window start"),
      to: dateProp("Window end, exclusive"),
    }),
    args: topExpensesArgs,
    run: async (ctx, a) => {
      const { items, ...flags } = await topExpenses(ctx.ownerId, ctx.range, a);
      return {
        result: { items: items.map(forModel), ...flags },
        block: items.length > 0 ? { type: "expenses", items } : null,
      };
    },
  }),
  searchExpenses: tool({
    def: fn(
      "searchExpenses",
      "Find expenses whose note or category contains the text (case-insensitive). Newest first.",
      {
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 10 },
        from: dateProp("Window start"),
        to: dateProp("Window end, exclusive"),
      },
      ["query"],
    ),
    args: searchExpensesArgs,
    run: async (ctx, a) => {
      const { items, ...flags } = await searchExpenses(ctx.ownerId, ctx.range, a);
      return {
        result: { items: items.map(forModel), ...flags },
        block: items.length > 0 ? { type: "expenses", items } : null,
      };
    },
  }),
  comparePeriods: tool({
    def: fn(
      "comparePeriods",
      "Compare total spend of period A against baseline period B. deltaPct is A's change vs B (null when B is 0). Periods may reach back one range length (at least one month) before the selected range start (e.g. last month when this month is selected); older periods are flagged outsideRange.",
      {
        aFrom: dateProp("Period A start"),
        aTo: dateProp("Period A end, exclusive"),
        bFrom: dateProp("Period B start"),
        bTo: dateProp("Period B end, exclusive"),
      },
      ["aFrom", "aTo", "bFrom", "bTo"],
    ),
    args: comparePeriodsArgs,
    run: async (ctx, a) => {
      const r = await comparePeriods(ctx.ownerId, ctx.range, a);
      return {
        result: { ...r, currency: CURRENCY },
        block: {
          type: "metric",
          label: "Compared with the earlier period",
          value: r.a.total,
          currency: CURRENCY,
          deltaPct: r.deltaPct,
        },
      };
    },
  }),
};

const TOOL_DEFS: ToolDef[] = Object.values(TOOLS).map((t) => t.def);

/** Run one tool call. Every failure becomes a tool error for the model, never a throw. */
async function runTool(call: ToolCall, ctx: ChatAgentContext): Promise<ToolOutcome> {
  if (!Object.prototype.hasOwnProperty.call(TOOLS, call.name)) {
    return { result: { error: "unknown_tool", detail: `No tool named ${call.name}.` }, block: null };
  }
  const t = TOOLS[call.name]!;

  let raw: unknown;
  try {
    raw = call.arguments.trim() === "" ? {} : JSON.parse(call.arguments);
  } catch {
    return { result: { error: "invalid_arguments", detail: "Arguments are not valid JSON." }, block: null };
  }
  const parsed = t.args.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ");
    return { result: { error: "invalid_arguments", detail }, block: null };
  }

  try {
    return await t.run(ctx, parsed.data);
  } catch (err) {
    // Fixed text: no message content, arguments or query params in logs.
    console.error(`[chat] tool ${call.name} failed:`, (err as Error)?.name ?? "error");
    return { result: { error: "tool_failed" }, block: null };
  }
}

/** YYYY-MM-DD for an instant in `tz` (falls back to fixed Dhaka time). */
function localDay(at: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(at);
  } catch {
    return dhakaDay(at.getTime());
  }
}

export function chatSystemPrompt(now: Date, tz: string, range: TimeRange): string {
  return [
    "You answer questions about the user's own expenses, using the tools provided.",
    `Today is ${localDay(now, tz)} in timezone ${tz} (current time ${now.toISOString()}).`,
    `The selected range is ${range.from.toISOString()} (inclusive) to ${range.to.toISOString()} (exclusive), local dates ${localDay(range.from, tz)} to ${localDay(new Date(range.to.getTime() - 1), tz)}.`,
    "Tool dates are ISO-8601 with offset. Anything outside the selected range is clamped to it; results then carry clamped: true, or outsideRange: true when none of the requested period is inside the range.",
    "Exception: comparePeriods may also read one range length (at least one month) before the selected range start, so comparing with the previous period of the same length works.",
    "If a requested period falls outside the selected range, say so and suggest widening the range.",
    "Answer only from tool results. Never guess or invent numbers.",
    `Amounts are in ${CURRENCY}. Keep answers short: one to three plain sentences. No emoji, no exclamation marks.`,
    "If the tools show zero or nothing for a period inside the range, say there is no spending for that in the selected range.",
    "If a question is outside this data, say so briefly.",
  ].join("\n");
}

export async function runChatAgent(ctx: ChatAgentContext): Promise<ChatResponse> {
  const now = ctx.now ?? new Date();
  const messages: AgentMessage[] = [
    { role: "system", content: chatSystemPrompt(now, ctx.tz, ctx.range) },
    ...ctx.messages.map((m) => ({ role: m.role, content: m.content })),
  ];
  const blocks: ChatBlock[] = [];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const final = round === MAX_ROUNDS;
    let completion: Completion;
    try {
      completion = await ctx.llm(messages, TOOL_DEFS, { toolChoice: final ? "none" : "auto" });
    } catch (err) {
      // Tool results already exist on the last round: answer calmly with them.
      if (final) {
        console.error("[chat] final llm round failed:", describeLlmError(err));
        return { reply: FALLBACK_REPLY, blocks };
      }
      throw new LlmCallError(err);
    }

    const text = completion.content.trim();
    if (completion.toolCalls.length === 0 || final) {
      // On the final round any tool calls are ignored (tool_choice "none").
      return { reply: text || FALLBACK_REPLY, blocks };
    }

    messages.push({
      role: "assistant",
      content: completion.content || null,
      tool_calls: completion.toolCalls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: c.arguments },
      })),
    });
    for (const [i, call] of completion.toolCalls.entries()) {
      const outcome =
        i < MAX_CALLS_PER_ROUND
          ? await runTool(call, ctx)
          : { result: { error: "too_many_calls" }, block: null };
      if (outcome.block && blocks.length < MAX_BLOCKS) blocks.push(outcome.block);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(outcome.result) });
    }
  }

  return { reply: FALLBACK_REPLY, blocks }; // unreachable: the final round returns
}
