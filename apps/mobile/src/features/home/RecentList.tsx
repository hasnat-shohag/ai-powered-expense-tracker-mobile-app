import { Pressable, StyleSheet, View } from "react-native";
import type { Expense } from "@expense/shared";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { expenseTitle, formatDay } from "../../format";
import { Amount, ListRow, Surface, Text, hasText } from "../../ui";
import { categoryLabel } from "../shared/spend";

export type RecentListProps = {
  expenses: Expense[];
  onPressExpense: (e: Expense) => void;
  onSeeAll: () => void;
};

/** The latest expenses of the period, with a "See all" link to Activity. */
export function RecentList({ expenses, onPressExpense, onSeeAll }: RecentListProps) {
  const { mode } = useTheme();
  if (expenses.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text variant="heading">Recent</Text>
        <Pressable
          onPress={onSeeAll}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="See all expenses"
          style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text variant="label" tone="muted">
            See all
          </Text>
        </Pressable>
      </View>
      <Surface radius="lg" padded={false} style={styles.card}>
        {expenses.map((e, i) => {
          const cat = categoryLabel(e.category);
          const title = hasText(expenseTitle(e)) ? expenseTitle(e) : cat;
          const day = formatDay(e.spentAt);
          // Category already is the title when there is no note.
          const subtitle = hasText(e.note) ? `${cat} · ${day}` : day;
          const tone = categoryColor(e.category, mode);
          return (
            <ListRow
              key={e.id}
              title={title}
              subtitle={subtitle}
              onPress={() => onPressExpense(e)}
              chevron={false}
              divider={i < expenses.length - 1}
              leading={
                <View style={[styles.tile, { backgroundColor: tone.bg }]}>
                  <View style={[styles.dot, { backgroundColor: tone.fg }]} />
                </View>
              }
              trailing={
                <Amount value={e.amount} currency={e.currency} variant="body" weight="500" />
              }
            />
          );
        })}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.space[3] },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { minHeight: 44, justifyContent: "center" },
  card: { paddingHorizontal: tokens.space[4] },
  tile: {
    width: 36,
    height: 36,
    borderRadius: tokens.radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
