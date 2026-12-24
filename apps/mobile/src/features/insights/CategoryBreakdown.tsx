import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Pressable, StyleSheet, View } from "react-native";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatAmount } from "../../lib/amount";
import { Surface, Text, type TextTone } from "../../ui";
import { categoryLabel } from "../shared/spend";
import type { CategoryInsight } from "./insightsModel";

export type CategoryBreakdownProps = {
  categories: CategoryInsight[];
  currency: string;
  /** Called with a real category key; the folded Other row is not pressable. */
  onPressCategory: (key: string) => void;
};

/** Visible + spoken change vs the previous period; null when there is none to show. */
function change(cat: CategoryInsight): { text: string; spoken: string; tone: TextTone } | null {
  if (cat.isNew) return { text: "New", spoken: "new this period", tone: "muted" };
  if (cat.deltaPct === null) return null;
  if (cat.deltaPct === 0) return { text: "Same", spoken: "same as before", tone: "muted" };
  const up = cat.deltaPct > 0;
  const pct = Math.abs(cat.deltaPct);
  return {
    text: `${up ? "▲" : "▼"} ${pct}%`,
    spoken: `${up ? "up" : "down"} ${pct} percent vs previous period`,
    tone: up ? "negative" : "positive",
  };
}

/** Category rows: color dot, name, share, change vs previous, amount. */
export function CategoryBreakdown({ categories, currency, onPressCategory }: CategoryBreakdownProps) {
  const { c, mode } = useTheme();
  if (categories.length === 0) return null;

  return (
    <Surface radius="lg" padded={false} style={styles.card}>
      <Text variant="heading" accessibilityRole="header" style={styles.heading}>
        By category
      </Text>
      {categories.map((cat, i) => {
        const label = cat.isOther ? `Other (${cat.otherCount ?? 0})` : categoryLabel(cat.key);
        const color = cat.isOther ? c.textMuted : categoryColor(cat.key, mode).fg;
        const pct = Math.round(cat.share * 100);
        const amount = formatAmount(cat.total, currency);
        const delta = change(cat);
        const spoken = `${label}, ${amount}, ${pct} percent${delta ? `, ${delta.spoken}` : ""}`;
        const pressable = !cat.isOther;

        return (
          <Pressable
            key={cat.key}
            onPress={pressable ? () => onPressCategory(cat.key) : undefined}
            disabled={!pressable}
            accessibilityRole={pressable ? "button" : undefined}
            accessibilityLabel={spoken}
            accessibilityHint={pressable ? "Shows these expenses in Activity" : undefined}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth },
              pressed && { backgroundColor: c.surfaceRaised },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: color }]} />
            <View style={styles.text}>
              <Text variant="body" weight="500" numberOfLines={1}>
                {label}
              </Text>
              <View style={styles.meta}>
                <Text variant="caption" tone="muted" tabular>
                  {pct}%
                </Text>
                {delta ? (
                  <>
                    <Text variant="caption" tone="muted">
                      ·
                    </Text>
                    <Text variant="caption" tone={delta.tone} tabular>
                      {delta.text}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>
            <Text variant="body" weight="500" tabular numberOfLines={1}>
              {amount}
            </Text>
            <View style={styles.chevron}>
              {pressable ? <ChevronRight size={20} strokeWidth={1.75} color={c.textMuted} /> : null}
            </View>
          </Pressable>
        );
      })}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", paddingBottom: tokens.space[1] },
  heading: {
    paddingHorizontal: tokens.space[5],
    paddingTop: tokens.space[5],
    paddingBottom: tokens.space[2],
  },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingLeft: tokens.space[5],
    paddingRight: tokens.space[3],
    paddingVertical: tokens.space[3],
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { flex: 1, gap: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: tokens.space[1] },
  chevron: { width: 20 },
});
