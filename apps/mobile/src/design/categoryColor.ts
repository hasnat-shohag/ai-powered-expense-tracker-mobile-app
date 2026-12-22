import type { Mode } from "./tokens";

type Pair = { fg: string; bg: string };
export type PaletteEntry = { name: string; dark: Pair; light: Pair };

export const PALETTE_NAMES = [
  "slate", "sand", "sage", "sky", "plum", "rose", "ochre", "teal",
] as const;

export const CATEGORY_PALETTE: readonly PaletteEntry[] = [
  { name: "slate", dark: { fg: "#B8C2D0", bg: "#23272E" }, light: { fg: "#3A4556", bg: "#E8EBF0" } },
  { name: "sand", dark: { fg: "#E0CFA8", bg: "#2C271E" }, light: { fg: "#6B5522", bg: "#F1EAD8" } },
  { name: "sage", dark: { fg: "#A9D1B2", bg: "#1F2A22" }, light: { fg: "#2F6140", bg: "#E1EFE4" } },
  { name: "sky", dark: { fg: "#9CCBEF", bg: "#1C2833" }, light: { fg: "#1F5683", bg: "#DDEBF6" } },
  { name: "plum", dark: { fg: "#D4B0E6", bg: "#2B2032" }, light: { fg: "#6A3A86", bg: "#EFE2F5" } },
  { name: "rose", dark: { fg: "#F0AFC4", bg: "#33202A" }, light: { fg: "#9A2F54", bg: "#F8E3EA" } },
  { name: "ochre", dark: { fg: "#E6BE6A", bg: "#2E2616" }, light: { fg: "#7A5400", bg: "#F5E8CC" } },
  { name: "teal", dark: { fg: "#8ED6D0", bg: "#17292A" }, light: { fg: "#146662", bg: "#D9EFEE" } },
];

const norm = (s: string) => s.trim().toLowerCase();

/** FNV-1a 32-bit. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Stable color for a category key. Canonical categories take palette slots in
 * order (index i -> i % 8) so they never move; everything else is hashed.
 */
export function categoryColor(
  key: string,
  mode: Mode,
  canonical?: string[],
): Pair {
  const k = norm(key);
  const ci = canonical ? canonical.findIndex((c) => norm(c) === k) : -1;
  const idx = ci >= 0 ? ci % CATEGORY_PALETTE.length : fnv1a(k) % CATEGORY_PALETTE.length;
  return CATEGORY_PALETTE[idx]![mode];
}
