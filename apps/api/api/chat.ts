import type { VercelRequest, VercelResponse } from "@vercel/node";
import { chatRequestSchema, type ChatResponse } from "@expense/shared";
import { requireAuth } from "../lib/auth.js";
import { badRequest, requireMethod, sendJson } from "../lib/http.js";
import { chatCompletionWithTools, describeLlmError } from "../lib/llm.js";
import { getAppSettings, getLlmConfig } from "../lib/settings.js";
import { ensureUser } from "../lib/users.js";
import { ASK_DAILY_LIMIT, claimAskSlot, dhakaDay, nextAskUsage } from "../lib/askUsage.js";
import { LlmCallError, runChatAgent } from "../lib/chatAgent.js";

const MAX_RANGE_MS = 400 * 24 * 60 * 60 * 1000;

/**
 * POST /api/chat — "Ask your data". Body `{messages, range}`; reply
 * `{reply, blocks}`. The model can only call fixed, owner-scoped query tools
 * clamped to `range` (lib/analytics.ts).
 *
 * Errors: 400 bad body / `bad_range` (from >= to or > 400 days),
 * 403 `ask_disabled`, 503 `llm_not_configured`, 429 `ask_limit`
 * (30/user/Dhaka day; counted before the LLM call), 502 `llm_failed`,
 * 500 `chat_failed`. Message content and keys are never logged or echoed.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (!requireMethod(req, res, ["POST"])) return;

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { messages } = parsed.data;
  const range = { from: new Date(parsed.data.range.from), to: new Date(parsed.data.range.to) };
  const span = range.to.getTime() - range.from.getTime();
  if (span <= 0 || span > MAX_RANGE_MS) return sendJson(res, 400, { error: "bad_range" });

  try {
    const settings = await getAppSettings();
    if (!settings.features.ask) return sendJson(res, 403, { error: "ask_disabled" });

    const config = await getLlmConfig("chat");
    if (!config) return sendJson(res, 503, { error: "llm_not_configured" });

    // Rate limit: cheap pre-check on the row we already read, then the atomic
    // guarded UPDATE (the real enforcement). Counted before calling the LLM.
    const { user } = await ensureUser(auth.ownerId, auth.claims);
    const day = dhakaDay();
    if (!nextAskUsage(user.usage, day, ASK_DAILY_LIMIT).allowed) {
      return sendJson(res, 429, { error: "ask_limit" });
    }
    if (!(await claimAskSlot(auth.ownerId, day, ASK_DAILY_LIMIT))) {
      return sendJson(res, 429, { error: "ask_limit" });
    }

    const body: ChatResponse = await runChatAgent({
      ownerId: auth.ownerId,
      tz: settings.defaults.timezone || "Asia/Dhaka",
      range,
      messages,
      llm: (msgs, tools, opts) => chatCompletionWithTools(config, msgs, tools, opts),
    });
    return sendJson(res, 200, body);
  } catch (err) {
    if (err instanceof LlmCallError) {
      console.error("[chat] llm call failed:", describeLlmError(err.cause));
      return sendJson(res, 502, { error: "llm_failed" });
    }
    console.error("[chat] failed:", (err as Error)?.name ?? "error");
    return sendJson(res, 500, { error: "chat_failed" });
  }
}
