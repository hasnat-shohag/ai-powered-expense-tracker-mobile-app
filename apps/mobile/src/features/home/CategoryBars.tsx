import { StyleSheet, View } from "react-native";
import { distinctCategoryColors } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatAmount } from "../../lib/amount";
import { Surface, Text } from "../../ui";
import { categoryLabel } from "../shared/spend";
import type { TopCategory } from "./homeModel";

export type CategoryBarsProps = {
  categories: TopCategory[];
  currency: string;
};

/** Horizontal share bars: label, amount and % over a hairline-colored track. */
export function CategoryBars({ categories, currency }: CategoryBarsProps) {
  const { c, mode } = useTheme();
  if (categories.length === 0) return null;
  // "Other" is last and drawn muted, so it never takes a hue from a real one.
  const colors = distinctCategoryColors(categories.map((cat) => cat.key), mode);

  return (
    <Surface radius="lg" padded={tokens.space[5]} style={styles.card}>
      <Text variant="heading">Where it went</Text>
      {categories.map((cat, i) => {
        const color = cat.isOther ? c.textMuted : colors[i]!.fg;
        const label = cat.isOther ? "Other" : categoryLabel(cat.key);
        const pct = Math.round(cat.share * 100);
        const amount = formatAmount(cat.total, currency);
        return (
          <View
            key={cat.isOther ? "__other" : cat.key}
            accessible
            accessibilityLabel={`${label}, ${amount}, ${pct} percent`}
            style={styles.row}
          >
            <View style={styles.labels}>
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text variant="body" weight="500" numberOfLines={1} style={styles.name}>
                {label}
              </Text>
              <Text variant="body" tabular>
                {amount}
              </Text>
              <Text variant="label" tone="muted" tabular style={styles.pct}>
                {pct}%
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.line }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: color, width: `${Math.max(cat.share * 100, 1)}%` },
                ]}
              />
            </View>
          </View>
        );
      })}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { gap: tokens.space[4] },
  row: { gap: tokens.space[2] },
  labels: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { flex: 1 },
  pct: { minWidth: 36, textAlign: "right" },
  track: { height: 6, borderRadius: tokens.radius.pill, overflow: "hidden" },
  fill: { height: 6, borderRadius: tokens.radius.pill },
});
