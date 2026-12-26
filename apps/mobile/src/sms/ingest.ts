/**
 * Moves messages from the native side into the app: drains what the SMS
 * receiver kept, catches up from the inbox, and stores each money message once
 * (see smsModel.planSms). Expenses wait for review; messages no rule can read
 * go to the Parse model when the AI fallback is on.
 */
import { PermissionsAndroid, Platform, type Permission } from "react-native";
import { SmsCapture, type NativeSms } from "../../modules/sms-capture";
import { captureText } from "../capture";
import { addPendingCapture, getMeta, newId, setMeta } from "../db";
import { nowIso } from "../db/ids";
import type { Draft } from "../drain";
import { insertSmsIfNew, lastCategoryForNote, listPendingSms } from "./store";
import { BACKFILL_DAYS, parseHint, planSms, smsToExpense } from "./smsModel";

const ENABLED_KEY = "sms.enabled";
const AI_FALLBACK_KEY = "sms.ai_fallback";
const INBOX_SINCE_KEY = "sms.inbox_since";
const INBOX_LIMIT = 300;
const READ_SMS = "android.permission.READ_SMS" as Permission;
const RECEIVE_SMS = "android.permission.RECEIVE_SMS" as Permission;
const POST_NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS" as Permission;

export interface SmsSettings {
  /** The user turned message reading on (after the disclosure). */
  enabled: boolean;
  /** Messages no rule can read may go to the Parse model. */
  aiFallback: boolean;
}

/** True when this build can read SMS (Android, sms-capture built in, permissions declared). */
export function smsSupported(): boolean {
  return Platform.OS === "android" && !!SmsCapture?.isSmsSupported();
}

export function smsPermissionGranted(): boolean {
  return !!SmsCapture?.hasSmsPermission();
}

export async function getSmsSettings(): Promise<SmsSettings> {
  const [enabled, ai] = await Promise.all([getMeta(ENABLED_KEY), getMeta(AI_FALLBACK_KEY)]);
  return { enabled: enabled === "1", aiFallback: ai !== "0" };
}

export async function setAiFallback(on: boolean): Promise<void> {
  await setMeta(AI_FALLBACK_KEY, on ? "1" : "0");
}

/**
 * Ask Android for the SMS permissions (call only from the disclosure screen,
 * right after the user taps Allow) and, if granted, turn reading on and import
 * the last BACKFILL_DAYS days. Also asks for notifications on Android 13+, so
 * new expenses can be announced. Returns whether SMS reading is now on.
 */
export async function enableSmsReading(aiFallback: boolean): Promise<boolean> {
  if (!smsSupported()) return false;
  await setAiFallback(aiFallback);
  const result = await PermissionsAndroid.requestMultiple([READ_SMS, RECEIVE_SMS]);
  const ok =
    result[READ_SMS] === PermissionsAndroid.RESULTS.GRANTED &&
    result[RECEIVE_SMS] === PermissionsAndroid.RESULTS.GRANTED;
  if (!ok) return false;
  if (Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(POST_NOTIFICATIONS).catch(() => null);
  }
  await setMeta(ENABLED_KEY, "1");
  await refreshSmsInbox();
  return true;
}

/** Stop reading. Android keeps the permission until the user removes it in Settings. */
export async function disableSmsReading(): Promise<void> {
  await setMeta(ENABLED_KEY, "0");
  SmsCapture?.drainQueue();
}

/** Store each message once. Returns how many new expenses wait for review. */
export async function ingestSms(messages: NativeSms[], opts: { aiFallback: boolean }): Promise<number> {
  let newExpenses = 0;
  for (const m of messages) {
    const rec = planSms(m, opts);
    if (!rec) continue;
    const stored = await insertSmsIfNew(rec);
    if (!stored) continue;
    if (rec.status === "pending") newExpenses++;
    if (rec.status === "sent_to_parse") {
      await addPendingCapture({ source: "sms", rawText: parseHint(rec.body) });
    }
  }
  return newExpenses;
}

let running: Promise<number> | null = null;

/**
 * Drain the receiver's queue and read the inbox since the last pass. Safe to
 * call often (app start, every return to the foreground); concurrent calls
 * share one pass. Returns how many new expenses wait for review.
 */
export function refreshSmsInbox(): Promise<number> {
  if (running) return running;
  running = (async () => {
    try {
      const settings = await getSmsSettings();
      if (!settings.enabled || !smsSupported() || !SmsCapture) return 0;
      // The receiver's queue mostly exists to raise the notification. With
      // inbox access, the inbox is the one source: the same message from both
      // would carry different timestamps and could slip past dedupe.
      const queued = SmsCapture.drainQueue();
      let messages: NativeSms[] = queued;
      if (smsPermissionGranted()) {
        const sinceRaw = await getMeta(INBOX_SINCE_KEY);
        const since = sinceRaw ? Number(sinceRaw) : Date.now() - BACKFILL_DAYS * 24 * 60 * 60 * 1000;
        messages = await SmsCapture.readInbox(since, INBOX_LIMIT);
        const newest = messages.reduce((max, m) => Math.max(max, m.receivedAt), since);
        await setMeta(INBOX_SINCE_KEY, String(newest));
      }
      const n = await ingestSms(messages, settings);
      SmsCapture.clearNotification();
      return n;
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * Text shared into the app: a money message the rules can read joins the
 * message review; anything else becomes an ordinary typed capture.
 * Returns "review" or "queued" for the caller's flash message.
 */
export async function handleSharedText(text: string): Promise<"review" | "queued"> {
  const rec = planSms({ sender: "Shared", body: text, receivedAt: Date.now() }, { aiFallback: false });
  if (rec?.status === "pending") {
    await insertSmsIfNew(rec);
    return "review";
  }
  // Not a readable expense message: let the Parse model read it like typed text.
  await captureText(text);
  return "queued";
}

/** Every pending message as one draft for the review screen. */
export async function buildSmsDraft(): Promise<Draft> {
  const pending = await listPendingSms();
  const now = nowIso();
  const items = [];
  const links: Record<string, string> = {};
  for (const p of pending) {
    const id = newId();
    const category = await lastCategoryForNote(p.parsed.description);
    items.push(smsToExpense(p, { id, groupId: newId(), now }, category));
    links[id] = p.id;
  }
  return { items, captureIds: [], imagePaths: [], sms: links };
}
