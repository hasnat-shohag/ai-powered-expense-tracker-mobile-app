import { describe, expect, it } from "vitest";
import { CATEGORY_PALETTE, PALETTE_NAMES, categoryColor } from "./categoryColor";
import { contrastRatio } from "./tokens";

describe("categoryColor", () => {
  it("is stable and in the palette", () => {
    const a = categoryColor("Food", "dark");
    expect(categoryColor("Food", "dark")).toEqual(a);
    expect(CATEGORY_PALETTE.map((p) => p.dark)).toContainEqual(a);
  });
  it("normalizes case and whitespace", () => {
    expect(categoryColor("  FOOD ", "light")).toEqual(categoryColor("food", "light"));
  });
  it("has the 8 named hues", () => {
    expect(PALETTE_NAMES).toEqual(["slate", "sand", "sage", "sky", "plum", "rose", "ochre", "teal"]);
    expect(CATEGORY_PALETTE).toHaveLength(8);
  });
  it("fg on bg >= 4.5 in both modes", () => {
    for (const p of CATEGORY_PALETTE) {
      for (const m of ["dark", "light"] as const) {
        expect(contrastRatio(p[m].fg, p[m].bg), `${p.name} ${m}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("canonical categories take palette slots in order", () => {
    const canon = ["Food", "Transport", "Bills"];
    canon.forEach((k, i) => {
      expect(categoryColor(k, "dark", canon)).toEqual(CATEGORY_PALETTE[i % 8]!.dark);
    });
    expect(categoryColor("transport", "light", canon)).toEqual(CATEGORY_PALETTE[1]!.light);
  });
  it("non-canonical keys hash into the palette", () => {
    const c = categoryColor("Gadgets", "dark", ["Food"]);
    expect(CATEGORY_PALETTE.map((p) => p.dark)).toContainEqual(c);
  });
  it("always returns a color for empty key", () => {
    expect(categoryColor("", "dark").fg).toMatch(/^#/);
  });
});
