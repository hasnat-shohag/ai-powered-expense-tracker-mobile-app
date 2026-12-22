import { describe, expect, it } from "vitest";
import { contrastRatio, tokens } from "./tokens";

describe("tokens", () => {
  it("contrastRatio basics", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const mode of ["dark", "light"] as const) {
    const c = tokens.color[mode];
    it(`${mode}: textMuted >= 4.5 on bg and surface`, () => {
      expect(contrastRatio(c.textMuted, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.textMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${mode}: text, positive, negative readable on bg`, () => {
      expect(contrastRatio(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.positive, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.negative, c.bg)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${mode}: onAccent on accent >= 4.5`, () => {
      expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("display line height fits Inter's ascenders, which Android clips otherwise", () => {
    const { fontSize, lineHeight } = tokens.type.display;
    expect(lineHeight).toBeGreaterThanOrEqual(Math.ceil(fontSize * 1.22));
  });

  it("type ramp has nothing under 12", () => {
    for (const t of Object.values(tokens.type)) {
      expect(t.fontSize).toBeGreaterThanOrEqual(12);
    }
  });
});
