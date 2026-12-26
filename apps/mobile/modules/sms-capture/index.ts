/**
 * JS face of the local `sms-capture` native module (Android only).
 *
 * `null` on iOS, web and in Expo Go, where the module isn't built in; every
 * caller treats that as "SMS capture unavailable" and the app keeps working.
 */
import { requireOptionalNativeModule } from "expo";

/** One message the native side kept (already filtered on the phone). */
export interface NativeSms {
  sender: string;
  body: string;
  /** Epoch milliseconds. */
  receivedAt: number;
}

/** Something the user shared into the app from another app. */
export type SharePayload = { kind: "text"; text: string } | { kind: "image"; uri: string };

interface Subscription {
  remove(): void;
}

interface SmsCaptureNative {
  isSmsSupported(): boolean;
  hasSmsPermission(): boolean;
  drainQueue(): NativeSms[];
  clearNotification(): void;
  readInbox(sinceMs: number, limit: number): Promise<NativeSms[]>;
  consumeInitialShare(): SharePayload | null;
  addListener(event: "onShare", listener: (payload: SharePayload) => void): Subscription;
}

export const SmsCapture = requireOptionalNativeModule<SmsCaptureNative>("SmsCapture");
