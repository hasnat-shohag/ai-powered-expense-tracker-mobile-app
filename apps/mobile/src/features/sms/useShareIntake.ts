import { useEffect } from "react";
import { SmsCapture, type SharePayload } from "../../../modules/sms-capture";
import { captureImageFromUri } from "../../capture";
import { useFlash } from "../../navigation/flash";
import { useBumpReload } from "../../navigation/reload";
import { handleSharedText } from "../../sms/ingest";

/**
 * Takes what the user shared into the app from another app (Android share
 * sheet): a bank or wallet SMS the rules can read joins the message review,
 * other text becomes a typed capture, and an image becomes a receipt capture.
 * Needs no SMS permission. Mount once inside the navigation shell.
 */
export function useShareIntake(): void {
  const flash = useFlash();
  const bumpReload = useBumpReload();

  useEffect(() => {
    if (!SmsCapture) return;
    const take = async (p: SharePayload) => {
      try {
        if (p.kind === "image") {
          await captureImageFromUri(p.uri);
          flash("Receipt added. Open + to read it.");
        } else {
          const where = await handleSharedText(p.text);
          flash(where === "review" ? "Expense added for review on Home" : "Added. Open + to read it.");
        }
        bumpReload();
      } catch {
        flash("Couldn't add what you shared");
      }
    };
    const initial = SmsCapture.consumeInitialShare();
    if (initial) void take(initial);
    const sub = SmsCapture.addListener("onShare", (p) => void take(p));
    return () => sub.remove();
  }, [flash, bumpReload]);
}
