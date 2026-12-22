/** Quiet Money design tokens. Pure data + helpers: no react-native import. */

export type ColorSet = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  line: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  positive: string;
  negative: string;
};

export type Mode = "dark" | "light";

const dark: ColorSet = {
  bg: "#0A0A0B",
  surface: "#141416",
  surfaceRaised: "#1C1C1F",
  line: "#26262A",
  text: "#F4F4F2",
  textMuted: "#8E8E93",
  accent: "#C8F169",
  onAccent: "#0A0A0B",
  positive: "#5BD69A",
  negative: "#FF7A6B",
};

const light: ColorSet = {
  bg: "#F6F6F3",
  surface: "#FFFFFF",
  surfaceRaised: "#FFFFFF",
  line: "#E7E6E1",
  text: "#111111",
  textMuted: "#6B6B66",
  accent: "#C8F169",
  onAccent: "#0A0A0B",
  positive: "#1B7F4C",
  negative: "#C4372A",
};

export type TypeStyle = {
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  weight: "400" | "500" | "600" | "700";
};

const type = {
  display: { fontSize: 44, lineHeight: 56, letterSpacing: -1.5, weight: "700" },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.5, weight: "600" },
  heading: { fontSize: 17, lineHeight: 22, weight: "600" },
  body: { fontSize: 15, lineHeight: 22, weight: "400" },
  label: { fontSize: 13, lineHeight: 16, weight: "500" },
  caption: { fontSize: 12, lineHeight: 16, weight: "400" },
} as const satisfies Record<string, TypeStyle>;

export const tokens = {
  color: { dark, light },
  type,
  radius: { sm: 10, md: 16, lg: 24, pill: 999 },
  /** 4pt grid; `inset` is the screen edge padding. */
  space: { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, inset: 20 },
  motion: {
    spring: { damping: 18, stiffness: 220 },
    fadeMs: 160,
    exitMs: 100,
  },
} as const;

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

/** WCAG 2.x contrast ratio between two #RRGGBB colors (1..21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
