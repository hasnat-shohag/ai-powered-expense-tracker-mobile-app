import * as FileSystem from "expo-file-system";
import type { Expense, ParseRequest } from "@expense/shared";
import { parseCaptures } from "../api/client";
import { deleteCaptureFile } from "../capture";
import {
  createExpenses,
  listPendingCaptures,
  removePendingCaptures,
  type PendingCapture,
} from "../db";
import { markSmsReviewed } from "../sms/store";
import { reviewOutcome } from "../sms/smsModel";
import { splitParsedGroups } from "./partial";

/**
 * The combined, editable draft produced by draining pending captures through
 * /parse. `items` is the flat list the user reviews; `captureIds` and
 * `imagePaths` are what to clean up once the draft is saved.
 */
export interface Draft {
  items: Expense[];
  captureIds: string[];
  imagePaths: (string | null)[];
  /** Captures that failed alone on the server; they stay queued. */
  skipped?: number;
  /**
   * Set for a draft built from messages: draft expense id → `sms_inbox` id.
   * Saving confirms the kept rows and labels removed ones "not an expense".
   */
  sms?: Record<string, string>;
}

async function toRequestCapture(c: PendingCapture) {
  if (c.source === "image" && c.imagePath) {
    const imageBase64 = await FileSystem.readAsStringAsync(c.imagePath, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return { clientId: c.id, source: c.source, text: "", imageBase64 };
  }
  // Sent as text so an API that predates the sms source still reads it; the
  // rows get their real source back in drainAndParse.
  if (c.source === "sms" || c.source === "notification") {
    return { clientId: c.id, source: "text" as const, text: c.rawText };
  }
  return { clientId: c.id, source: c.source, text: c.rawText };
}

/**
 * Send every pending capture to /parse and return a single combined draft
 * across all of them. Requires network; throws ApiError/AuthError on failure
 * (the captures stay queued so a retry is safe). Returns an empty draft when
 * nothing is pending.
 */
export async function drainAndParse(): Promise<Draft> {
  const pending = await listPendingCaptures();
  if (pending.length === 0) {
    return { items: [], captureIds: [], imagePaths: [] };
  }

  const captures = await Promise.all(pending.map(toRequestCapture));
  // allowPartial: a capture that fails alone (e.g. out of time) comes back as
  // a group with `error` and stays queued instead of failing the batch.
  const req: ParseRequest = { captures, allowPartial: true };
  const { groups } = await parseCaptures(req);

  const sourceOf = new Map(pending.map((c) => [c.id, c.source]));
  const restored = groups.map((g) => {
    const source = sourceOf.get(g.clientId);
    return source ? { ...g, expenses: g.expenses.map((e) => ({ ...e, source })) } : g;
  });
  return splitParsedGroups<Expense>(pending, restored);
}

/**
 * Commit a reviewed draft: write the (possibly edited) rows to the local
 * mirror + outbox, then clear the drained captures and their image files.
 * Rows are saved first so a mid-way failure never loses a confirmed expense;
 * the captures remain queued until their rows are durably stored.
 */
export async function saveDraft(
  edited: Expense[],
  drained: { captureIds: string[]; imagePaths: (string | null)[]; sms?: Record<string, string> },
): Promise<void> {
  await createExpenses(edited);
  await removePendingCaptures(drained.captureIds);
  await Promise.all(drained.imagePaths.map((p) => deleteCaptureFile(p)));
  if (drained.sms) {
    const { confirmed, rejected } = reviewOutcome(drained.sms, edited.map((e) => e.id));
    await markSmsReviewed(confirmed, rejected);
  }
}
