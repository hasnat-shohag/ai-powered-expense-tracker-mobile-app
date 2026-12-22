import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";
import { fontFamily } from "../design/fonts";
import { useTheme } from "../design/theme";
import { tokens, type ColorSet } from "../design/tokens";

export type TextVariant = keyof typeof tokens.type;
export type TextTone =
  | "default"
  | "muted"
  | "accent"
  | "onAccent"
  | "positive"
  | "negative";
export type TextWeight = "400" | "500" | "600" | "700";

export type TextProps = RNTextProps & {
  /** Type ramp step. Default `body`. */
  variant?: TextVariant;
  /** Semantic color from the theme. Default `default` (c.text). */
  tone?: TextTone;
  /** Explicit color; wins over `tone`. Pass a theme value, never a literal. */
  color?: string;
  /** Overrides the variant's weight. */
  weight?: TextWeight;
  /** Tabular figures, for amounts and counts. */
  tabular?: boolean;
  align?: TextStyle["textAlign"];
};

export function toneColor(c: ColorSet, tone: TextTone): string {
  switch (tone) {
    case "muted":
      return c.textMuted;
    case "accent":
      return c.accent;
    case "onAccent":
      return c.onAccent;
    case "positive":
      return c.positive;
    case "negative":
      return c.negative;
    default:
      return c.text;
  }
}

/**
 * The only text component. Weight is expressed through `fontFamily` (one
 * registered Inter face per weight) so it renders the same on Android, where
 * `fontWeight` on a custom family is unreliable.
 */
export function Text({
  variant = "body",
  tone = "default",
  color,
  weight,
  tabular,
  align,
  style,
  ...rest
}: TextProps) {
  const { c } = useTheme();
  const t = tokens.type[variant];
  const base: TextStyle = {
    fontFamily: fontFamily[weight ?? t.weight],
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    letterSpacing: "letterSpacing" in t ? t.letterSpacing : 0,
    color: color ?? toneColor(c, tone),
    textAlign: align,
    fontVariant: tabular ? ["tabular-nums"] : undefined,
  };
  return <RNText {...rest} style={[base, style]} />;
}
