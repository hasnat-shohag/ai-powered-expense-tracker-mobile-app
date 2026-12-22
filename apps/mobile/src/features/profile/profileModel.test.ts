import { describe, expect, it } from "vitest";
import { accountErrorCopy, firstText, initials, lastSyncedLabel } from "./profileModel";

describe("initials", () => {
  it("uses first and last word of the name", () => {
    expect(initials("Hasan Mahmud Rafi")).toBe("HR");
    expect(initials("  rafi ")).toBe("R");
  });
  it("falls back to the email, then ?", () => {
    expect(initials("", "zara@example.com")).toBe("Z");
    expect(initials(null, null)).toBe("?");
  });
});

describe("lastSyncedLabel", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  it("omits a missing or bad timestamp", () => {
    expect(lastSyncedLabel(null, now)).toBeNull();
    expect(lastSyncedLabel("not a date", now)).toBeNull();
  });
  it("buckets seconds, minutes, hours and days", () => {
    expect(lastSyncedLabel("2026-12-22T11:59:30.000Z", now)).toBe("Last synced just now");
    expect(lastSyncedLabel("2026-12-22T11:57:00.000Z", now)).toBe("Last synced 3 min ago");
    expect(lastSyncedLabel("2026-12-22T10:00:00.000Z", now)).toBe("Last synced 2 h ago");
    expect(lastSyncedLabel("2026-12-21T12:00:00.000Z", now)).toBe("Last synced 1 day ago");
    expect(lastSyncedLabel("2026-12-18T12:00:00.000Z", now)).toBe("Last synced 4 days ago");
  });
  it("treats a future stamp (clock skew) as just now", () => {
    expect(lastSyncedLabel("2026-12-22T12:05:00.000Z", now)).toBe("Last synced just now");
  });
});

describe("firstText", () => {
  it("skips empty and literal undefined/null strings", () => {
    expect(firstText(undefined, "", "undefined", " null ", "Rafi")).toBe("Rafi");
    expect(firstText(null, "  ")).toBeNull();
  });
});

describe("accountErrorCopy", () => {
  it("maps status to fixed copy and never shows the server body", () => {
    expect(accountErrorCopy(401)).toBe("Session rejected. Sign out and back in.");
    expect(accountErrorCopy(0)).toBe("You are offline. Try again when connected.");
    expect(accountErrorCopy(500)).toBe("Something went wrong. Try again.");
    expect(accountErrorCopy(null)).toBe("Something went wrong. Try again.");
  });
});
