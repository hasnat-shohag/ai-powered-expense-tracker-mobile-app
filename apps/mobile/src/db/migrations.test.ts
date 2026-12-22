import { describe, expect, it } from "vitest";
import { migrations, TARGET_VERSION } from "./migrations";

describe("sqlite migrations", () => {
  it("targets version 2", () => {
    expect(TARGET_VERSION).toBe(2);
  });

  it("v2 adds note, backfills it and drops merchant/description", () => {
    const v2 = migrations[1];
    expect(v2).toContain("ADD COLUMN note");
    expect(v2).toContain("DROP COLUMN merchant");
    expect(v2).toContain("DROP COLUMN description");
    expect(v2).toContain("substr(");
  });
});
