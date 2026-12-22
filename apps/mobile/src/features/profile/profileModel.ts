/** Pure helpers for the Profile screens. No react-native import (tested in Node). */

/** Up to two initials from a name, else the first letter of the email, else "?". */
export function initials(name: string | null | undefined, email?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 0) {
    const first = words[0]!.charAt(0);
    const last = words.length > 1 ? words[words.length - 1]!.charAt(0) : "";
    return (first + last).toUpperCase();
  }
  const e = (email ?? "").trim();
  return e ? e.charAt(0).toUpperCase() : "?";
}

/**
 * "Last synced just now" / "3 min ago" / "2 h ago" / "4 days ago". Returns
 * null for a missing or unparseable timestamp so the caller omits the line.
 */
export function lastSyncedLabel(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const sec = Math.max(0, Math.floor((now - t) / 1000));
  if (sec < 60) return "Last synced just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `Last synced ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Last synced ${h} h ago`;
  const d = Math.floor(h / 24);
  return `Last synced ${d} ${d === 1 ? "day" : "days"} ago`;
}

/** First non-empty, renderable string, else null. */
export function firstText(...values: (string | null | undefined)[]): string | null {
  for (const v of values) {
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (t && t !== "undefined" && t !== "null") return t;
  }
  return null;
}

/**
 * Fixed copy for a failed account request, by HTTP status (0 = offline, null
 * = not an API error). The server's message/body is never shown.
 */
export function accountErrorCopy(status: number | null): string {
  if (status === 401) return "Session rejected. Sign out and back in.";
  if (status === 0) return "You are offline. Try again when connected.";
  return "Something went wrong. Try again.";
}
