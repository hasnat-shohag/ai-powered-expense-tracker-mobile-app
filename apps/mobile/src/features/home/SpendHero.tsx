import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Polygon, Polyline } from "react-native-svg";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatAmount } from "../../lib/amount";
import { Amount, Surface, Text } from "../../ui";

const SPARK_H = 56;
const PAD = 4;

/** 30-day sparkline: one stroke, no axes. Flat hairline when there is no spend. */
function Sparkline({ values }: { values: number[] }) {
  const { c, mode } = useTheme();
  const [w, setW] = useState(0);
  const max = Math.max(0, ...values);
  const n = values.length;

  let points = "";
  let last: { x: number; y: number } | null = null;
  if (w > 0 && n > 1) {
    const step = (w - PAD * 2) / (n - 1);
    const pts = values.map((v, i) => {
      const x = PAD + i * step;
      const y = max > 0 ? PAD + (1 - v / max) * (SPARK_H - PAD * 2) : SPARK_H - PAD;
      return { x, y };
    });
    points = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    last = pts[pts.length - 1] ?? null;
  }

  // Lime on white is too faint to read, so light mode draws the line in ink
  // over a soft accent area; dark mode uses the accent stroke directly.
  const stroke = max === 0 ? c.line : mode === "dark" ? c.accent : c.text;
  const area =
    points && last && max > 0
      ? `${PAD},${SPARK_H - PAD} ${points} ${last.x.toFixed(1)},${SPARK_H - PAD}`
      : "";

  return (
    <View
      style={styles.spark}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {points ? (
        <Svg width={w} height={SPARK_H}>
          {area ? (
            <Polygon points={area} fill={c.accent} fillOpacity={mode === "dark" ? 0.08 : 0.35} />
          ) : null}
          <Polyline
            points={points}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {last && max > 0 ? <Circle cx={last.x} cy={last.y} r={3} fill={stroke} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}

export type SpendHeroProps = {
  total: number;
  currency: string;
  deltaPct: number | null;
  /** Short name of the comparison period, e.g. "Nov". */
  previousLabel: string;
  spark: number[];
  onPress?: () => void;
};

/** Display-size month total, change vs last month, 30-day sparkline. */
export function SpendHero({
  total,
  currency,
  deltaPct,
  previousLabel,
  spark,
  onPress,
}: SpendHeroProps) {
  const up = deltaPct !== null && deltaPct > 0;
  const down = deltaPct !== null && deltaPct < 0;
  const deltaText =
    deltaPct === null
      ? null
      : deltaPct === 0
        ? `Same as ${previousLabel}`
        : `${up ? "▲" : "▼"} ${Math.abs(deltaPct)}% vs ${previousLabel}`;
  const deltaSpoken =
    deltaPct === null
      ? ""
      : deltaPct === 0
        ? `, same as ${previousLabel}`
        : `, ${up ? "up" : "down"} ${Math.abs(deltaPct)} percent vs ${previousLabel}`;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Spent ${formatAmount(total, currency)}${deltaSpoken}`}
      accessibilityHint={onPress ? "Opens insights" : undefined}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <Surface radius="lg" padded={tokens.space[5]} style={styles.card}>
        <Text variant="label" tone="muted">
          Spent
        </Text>
        <Amount value={total} currency={currency} variant="display" numberOfLines={1} adjustsFontSizeToFit />
        {deltaText ? (
          <Text variant="label" tone={up ? "negative" : down ? "positive" : "muted"} tabular>
            {deltaText}
          </Text>
        ) : (
          <Text variant="label" tone="muted">
            Nothing to compare with {previousLabel}
          </Text>
        )}
        <Sparkline values={spark} />
        <Text variant="caption" tone="muted">
          Last 30 days
        </Text>
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: tokens.space[1] },
  spark: { height: SPARK_H, marginTop: tokens.space[4] },
});
