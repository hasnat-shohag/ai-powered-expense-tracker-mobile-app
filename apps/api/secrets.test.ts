import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";

const h = vi.hoisted(() => ({ key: "" as string | undefined }));
vi.mock("./lib/env.js", () => ({
  env: () => ({ SETTINGS_ENCRYPTION_KEY: h.key }),
}));

const { encryptSecret, decryptSecret } = await import("./lib/secrets.js");

beforeEach(() => {
  h.key = randomBytes(32).toString("base64");
});

describe("encryptSecret / decryptSecret", () => {
  it("round-trips to the original", () => {
    const blob = encryptSecret("sk-test-1234567890");
    expect(blob.startsWith("v1:")).toBe(true);
    expect(blob.split(":")).toHaveLength(4);
    expect(blob).not.toContain("sk-test-1234567890");
    expect(decryptSecret(blob)).toBe("sk-test-1234567890");
  });

  it("throws when one ciphertext char is tampered with", () => {
    const blob = encryptSecret("sk-test-1234567890");
    const [v, iv, tag, ct] = blob.split(":") as [string, string, string, string];
    // The first base64 char carries the top 6 bits of the first byte, so any
    // change to it changes the ciphertext.
    const flipped = (ct[0] === "A" ? "B" : "A") + ct.slice(1);
    expect(() => decryptSecret([v, iv, tag, flipped].join(":"))).toThrow();
  });

  it("produces different output for the same input (random IV)", () => {
    expect(encryptSecret("same-input")).not.toBe(encryptSecret("same-input"));
  });

  it("rejects a malformed blob", () => {
    expect(() => decryptSecret("not-a-blob")).toThrow();
  });

  it("throws a clear error when SETTINGS_ENCRYPTION_KEY is missing", () => {
    h.key = undefined;
    expect(() => encryptSecret("x")).toThrow(/SETTINGS_ENCRYPTION_KEY/);
  });

  it("throws a clear error when the key is not 32 bytes", () => {
    h.key = randomBytes(16).toString("base64");
    expect(() => encryptSecret("x")).toThrow(/32 bytes/);
  });
});
