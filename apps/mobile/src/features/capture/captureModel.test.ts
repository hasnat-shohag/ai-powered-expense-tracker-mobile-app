import { describe, expect, it } from "vitest";
import {
  accumulateTranscript,
  appendToComposer,
  AI_NOT_SET_UP,
  classifyParseError,
  readingLabel,
  reviewLabel,
  waitingLabel,
} from "./captureModel";

describe("accumulateTranscript", () => {
  it("keeps committed finals across segments and shows interim after them", () => {
    let s = accumulateTranscript("", "lunch 320", false);
    expect(s).toEqual({ committed: "", shown: "lunch 320" });
    s = accumulateTranscript(s.committed, "lunch 320 ", true);
    expect(s).toEqual({ committed: "lunch 320", shown: "lunch 320" });
    s = accumulateTranscript(s.committed, "at Star", false);
    expect(s).toEqual({ committed: "lunch 320", shown: "lunch 320 at Star" });
    s = accumulateTranscript(s.committed, "at Star Kabab cash", true);
    expect(s.committed).toBe("lunch 320 at Star Kabab cash");
  });
});

describe("appendToComposer", () => {
  it("appends with one space, ignores blank", () => {
    expect(appendToComposer("", " tea 20 ")).toBe("tea 20");
    expect(appendToComposer("lunch 320 ", "cash")).toBe("lunch 320 cash");
    expect(appendToComposer("lunch", "  ")).toBe("lunch");
  });
});

describe("labels", () => {
  it("formats counts", () => {
    expect(waitingLabel(3)).toBe("3 waiting");
    expect(reviewLabel(2)).toBe("Review 2");
    expect(readingLabel(1)).toBe("Reading 1 capture…");
    expect(readingLabel(3)).toBe("Reading 3 captures…");
  });
});

describe("classifyParseError", () => {
  const RAW = 'Request to /api/parse failed (500). {"error":"internal","detail":"stack at db.ts:12"}';
  it("treats status 0 as offline", () => {
    expect(classifyParseError(0, null)).toEqual({ kind: "offline" });
  });
  it("maps 503 llm_not_configured to the calm set-up message", () => {
    expect(classifyParseError(503, { error: "llm_not_configured" })).toEqual({
      kind: "notConfigured",
      message: AI_NOT_SET_UP,
    });
    expect(AI_NOT_SET_UP).toBe("AI is not set up yet. An admin can add a key in Profile → Admin.");
  });
  it("maps 401 to the session copy", () => {
    expect(classifyParseError(401, null)).toEqual({ kind: "error", message: "Session rejected. Sign out and back in." });
  });
  it("maps 403 feature_disabled to the turned-off copy", () => {
    expect(classifyParseError(403, { error: "feature_disabled" })).toEqual({
      kind: "error",
      message: "That capture type is turned off.",
    });
  });
  it("maps 400 and 413 to the edit-the-text copy", () => {
    const m = "That capture couldn't be read. Edit the text and try again.";
    expect(classifyParseError(400, { error: "invalid_body", issues: [{ message: "x" }] })).toEqual({ kind: "error", message: m });
    expect(classifyParseError(413, null)).toEqual({ kind: "error", message: m });
  });
  it("uses fixed copy for everything else and never shows the server body", () => {
    const generic = { kind: "error", message: "Couldn't read that. Try again or edit the text." };
    expect(classifyParseError(500, { error: "internal", detail: RAW })).toEqual(generic);
    expect(classifyParseError(503, { error: "upstream" })).toEqual(generic);
    expect(classifyParseError(null, undefined)).toEqual(generic);
    expect(classifyParseError(502, RAW)).toEqual(generic);
  });
});
