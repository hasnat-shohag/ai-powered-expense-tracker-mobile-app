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
  it("treats status 0 as offline", () => {
    expect(classifyParseError(0, "Network request failed")).toEqual({ kind: "offline" });
  });
  it("never surfaces undefined", () => {
    expect(classifyParseError(500, "Server said no")).toEqual({ kind: "error", message: "Server said no" });
    expect(classifyParseError(null, undefined)).toEqual({ kind: "error", message: "Something went wrong." });
    expect(classifyParseError(null, "undefined").kind).toBe("error");
  });
  it("maps 503 llm_not_configured to the calm set-up message", () => {
    expect(
      classifyParseError(503, 'Request to /api/parse failed (503). {"error":"llm_not_configured"}'),
    ).toEqual({ kind: "notConfigured", message: AI_NOT_SET_UP });
    expect(AI_NOT_SET_UP).toBe("AI is not set up yet. An admin can add a key in Profile → Admin.");
  });
  it("keeps other 503s as plain errors", () => {
    expect(classifyParseError(503, "Service Unavailable").kind).toBe("error");
  });
});
