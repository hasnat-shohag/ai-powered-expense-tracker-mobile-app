import { describe, expect, it } from "vitest";
import { skippedLabel, splitParsedGroups } from "./partial";

const exp = (id: string) => ({ id }) as never;

describe("splitParsedGroups", () => {
  const pending = [
    { id: "c1", imagePath: null },
    { id: "c2", imagePath: "file:///r2.jpg" },
    { id: "c3", imagePath: null },
  ];

  it("keeps failed captures queued: only parsed ones are drained", () => {
    const out = splitParsedGroups(pending, [
      { clientId: "c1", expenses: [exp("e1")] },
      { clientId: "c2", expenses: [], error: "timeout" },
      { clientId: "c3", expenses: [exp("e3"), exp("e4")] },
    ]);
    expect(out.items.map((e) => (e as { id: string }).id)).toEqual(["e1", "e3", "e4"]);
    expect(out.captureIds).toEqual(["c1", "c3"]);
    expect(out.imagePaths).toEqual([null, null]);
    expect(out.skipped).toBe(1);
  });

  it("drains everything when nothing failed (an empty result still drains its capture)", () => {
    const out = splitParsedGroups(pending, [
      { clientId: "c1", expenses: [] },
      { clientId: "c2", expenses: [exp("e2")] },
      { clientId: "c3", expenses: [] },
    ]);
    expect(out.captureIds).toEqual(["c1", "c2", "c3"]);
    expect(out.imagePaths).toEqual([null, "file:///r2.jpg", null]);
    expect(out.skipped).toBe(0);
  });
});

describe("skippedLabel", () => {
  it("is calm, counts, and empty for zero", () => {
    expect(skippedLabel(0)).toBeNull();
    expect(skippedLabel(1)).toBe("1 capture couldn't be read. It's still waiting.");
    expect(skippedLabel(2)).toBe("2 captures couldn't be read. They're still waiting.");
  });
});
