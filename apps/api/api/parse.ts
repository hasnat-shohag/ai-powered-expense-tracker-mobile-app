import type { VercelRequest, VercelResponse } from "@vercel/node";
import { v7 as uuidv7 } from "uuid";
import {
  parseRequestSchema,
  type Expense,
  type ParsedGroup,
  type ParseResponse,
} from "@expense/shared";
import { requireAuth } from "../lib/auth.js";
import { LlmTimeoutError, parseExpenses, type LlmConfig } from "../lib/llm.js";
import { MIN_ATTEMPT_MS, PARSE_REQUEST_BUDGET_MS } from "../lib/parseBudget.js";
import { getAppSettings, getLlmConfig } from "../lib/settings.js";
import { uploadReceipt } from "../lib/r2.js";

/**
 * POST /api/parse — turn raw captures into structured, editable draft rows.
 *
 * For each capture: image captures are uploaded to R2 (proxy) and sent to the
 * multimodal LLM; text/voice captures are sent as text. The model returns an
 * array of line items sharing one server-assigned group_id. Nothing is written
 * to the DB here — the user confirms the draft first.
 *
 * LLM config comes from the admin settings store (active provider key, else
 * env OPENAI_*). With neither: 503 `{error:"llm_not_configured"}`, checked
 * before any upload. Image captures with `features.receipts` off, or voice
 * captures with `features.voice` off: 403 `{error:"feature_disabled"}`.
 *
 * One deadline (PARSE_REQUEST_BUDGET_MS from the start) is shared by every
 * capture and attempt. A capture that fails (out of time, or unreadable) fails
 * alone: with `allowPartial` it comes back as a group with `error` and no
 * expenses; without it (older apps) or when every capture failed, the request
 * fails — 504 `{error:"parse_timeout"}` if time ran out, else 502.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const deadlineAt = Date.now() + PARSE_REQUEST_BUDGET_MS;
  if (!(await requireAuth(req, res))) return;
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }

  const parsed = parseRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "bad request", issues: parsed.error.issues });
    return;
  }

  const nowIso = new Date().toISOString();
  const groups: ParsedGroup[] = [];
  const captures = parsed.data.captures;
  const isImage = (c: (typeof captures)[number]) => c.source === "image" && !!c.imageBase64;

  try {
    const settings = await getAppSettings();
    const tz = settings.defaults.timezone || "Asia/Dhaka";

    const disabled = captures.some(
      (c) => (c.source === "image" && !settings.features.receipts) || (c.source === "voice" && !settings.features.voice),
    );
    if (disabled) {
      res.status(403).json({ error: "feature_disabled" });
      return;
    }

    // Resolve every needed config up front so a missing one fails fast.
    const configs = new Map<"parse" | "vision", LlmConfig>();
    for (const purpose of new Set(captures.map((c) => (isImage(c) ? "vision" : "parse")))) {
      const config = await getLlmConfig(purpose);
      if (!config) {
        res.status(503).json({ error: "llm_not_configured" });
        return;
      }
      configs.set(purpose, config);
    }

    let lastErr: unknown = null;
    let timedOut = false;
    let failed = 0;
    // Captures are independent, so they run concurrently and share the deadline.
    // Promise.all keeps the groups in request order.
    const results = captures.map(async (capture): Promise<ParsedGroup> => {
      const groupId = uuidv7();
      let receiptKey: string | null = null;
      try {
        if (deadlineAt - Date.now() < MIN_ATTEMPT_MS) throw new LlmTimeoutError("Parse budget spent");
        if (isImage(capture)) {
          receiptKey = await uploadReceipt(groupId, capture.imageBase64!);
        }

        const items = await parseExpenses(
          configs.get(isImage(capture) ? "vision" : "parse")!,
          {
            text: capture.text,
            imageBase64: capture.imageBase64,
            nowIso,
            tz,
            categories: settings.categories,
            promptNotes: settings.promptNotes,
            currency: settings.defaults.currency,
          },
          { deadlineAt },
        );

        const expenses: Expense[] = items.map((it) => ({
          id: uuidv7(),
          groupId,
          amount: it.amount,
          currency: it.currency,
          category: it.category,
          note: it.note,
          paymentMethod: it.paymentMethod,
          source: capture.source,
          rawInput: capture.text ?? "",
          receiptKey,
          spentAt: it.spentAt,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        }));

        return { clientId: capture.clientId, groupId, receiptKey, expenses };
      } catch (err) {
        failed++;
        lastErr = err;
        const timeout = err instanceof LlmTimeoutError;
        if (timeout) timedOut = true;
        return { clientId: capture.clientId, groupId, receiptKey, expenses: [], error: timeout ? "timeout" : "failed" };
      }
    });
    groups.push(...(await Promise.all(results)));

    if (failed > 0 && (failed === captures.length || !parsed.data.allowPartial)) {
      if (timedOut) res.status(504).json({ error: "parse_timeout" });
      else res.status(502).json({ error: "parse failed", detail: String(lastErr) });
      return;
    }

    const body: ParseResponse = { groups };
    res.status(200).json(body);
  } catch (err) {
    res.status(502).json({ error: "parse failed", detail: String(err) });
  }
}
