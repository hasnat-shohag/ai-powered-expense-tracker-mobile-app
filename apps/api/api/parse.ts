import type { VercelRequest, VercelResponse } from "@vercel/node";
import { v7 as uuidv7 } from "uuid";
import {
  parseRequestSchema,
  type Expense,
  type ParsedGroup,
  type ParseResponse,
} from "@expense/shared";
import { requireAuth } from "../lib/auth.js";
import { parseExpenses, type LlmConfig } from "../lib/llm.js";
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
 * before any upload.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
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

    for (const capture of captures) {
      const groupId = uuidv7();

      let receiptKey: string | null = null;
      if (isImage(capture)) {
        receiptKey = await uploadReceipt(groupId, capture.imageBase64!);
      }

      const items = await parseExpenses(configs.get(isImage(capture) ? "vision" : "parse")!, {
        text: capture.text,
        imageBase64: capture.imageBase64,
        nowIso,
        tz,
        categories: settings.categories,
        promptNotes: settings.promptNotes,
        currency: settings.defaults.currency,
      });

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

      groups.push({ clientId: capture.clientId, groupId, receiptKey, expenses });
    }

    const body: ParseResponse = { groups };
    res.status(200).json(body);
  } catch (err) {
    res.status(502).json({ error: "parse failed", detail: String(err) });
  }
}
