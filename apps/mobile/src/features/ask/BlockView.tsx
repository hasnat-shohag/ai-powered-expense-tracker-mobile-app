import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { ChatBlock, Expense } from "@expense/shared";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatAmount } from "../../lib/amount";
import { Amount, Surface, Text } from "../../ui";
import { ExpenseListItem } from "../activity/ExpenseListItem";
import { barLabel, barShare, deltaText, isCategoryBars } from "./askModel";

export type BlockViewProps = {
  block: ChatBlock;
  /** Currency for bars (they carry none): the reply's metric currency, else BDT. */
  currency: string;
  onPressExpense: (e: Expense) => void;
};

/** Rows shown before "Show all" on a long bars block. */
const BARS_PREVIEW = 8;

type MetricBlock = Extract<ChatBlock, { type: "metric" }>;
type BarsBlock = Extract<ChatBlock, { type: "bars" }>;
type ExpensesBlock = Extract<ChatBlock, { type: "expenses" }>;

function MetricView({ block }: { block: MetricBlock }) {
  const delta = deltaText(block.deltaPct);
  return (
    <Surface radius="md" padded={tokens.space[4]} style={styles.metric}>
      {block.label.trim() ? (
        <Text variant="label" tone="muted" numberOfLines={2}>
          {block.label}
        </Text>
      ) : null}
      <Amount value={block.value} currency={block.currency} variant="title" numberOfLines={1} adjustsFontSizeToFit />
      {delta ? (
        <Text variant="label" tone={delta.tone} tabular>
          {delta.text}
        </Text>
      ) : null}
    </Surface>
  );
}

function BarsView({ block, currency }: { block: BarsBlock; currency: string }) {
  const { c, mode } = useTheme();
  const [all, setAll] = useState(false);
  if (block.items.length === 0) return null;

  const byCategory = isCategoryBars(block.title);
  const max = Math.max(...block.items.map((i) => i.total));
  // Lime on white is too faint for a mark, so light mode highlights in ink.
  const highlight = mode === "dark" ? c.accent : c.text;
  const items = all ? block.items : block.items.slice(0, BARS_PREVIEW);
  const hidden = block.items.length - items.length;

  return (
    <Surface radius="md" padded={tokens.space[4]} style={styles.bars}>
      {block.title.trim() ? (
        <Text variant="label" tone="muted">
          {block.title}
        </Text>
      ) : null}
      {items.map((item, i) => {
        const label = barLabel(block.title, item.key);
        const amount = formatAmount(item.total, currency);
        // Category bars wear their category color; others highlight the largest.
        const color = byCategory
          ? categoryColor(item.key, mode).fg
          : item.total === max
            ? highlight
            : c.textMuted;
        return (
          <View
            key={`${item.key}-${i}`}
            accessible
            accessibilityLabel={`${label}, ${amount}`}
            style={styles.barRow}
          >
            <View style={styles.barLabels}>
              {byCategory ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
              <Text variant="label" numberOfLines={1} style={styles.flex}>
                {label}
              </Text>
              <Text variant="label" tabular>
                {amount}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.line }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: color, width: `${Math.max(barShare(item.total, max) * 100, 1)}%` },
                ]}
              />
            </View>
          </View>
        );
      })}
      {hidden > 0 ? (
        <Pressable
          onPress={() => setAll(true)}
          accessibilityRole="button"
          accessibilityLabel={`Show all ${block.items.length}`}
          hitSlop={4}
          style={({ pressed }) => [styles.more, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text variant="label" tone="muted">
            Show all {block.items.length}
          </Text>
        </Pressable>
      ) : null}
    </Surface>
  );
}

function ExpensesView({
  block,
  onPressExpense,
}: {
  block: ExpensesBlock;
  onPressExpense: (e: Expense) => void;
}) {
  const { c } = useTheme();
  if (block.items.length === 0) return null;
  return (
    <Surface radius="md" padded={false} style={styles.expenses}>
      {block.items.map((e, i) => (
        <View
          key={e.id}
          style={i > 0 ? [styles.divided, { borderTopColor: c.line }] : undefined}
        >
          <ExpenseListItem expense={e} showDate inset={false} onPress={onPressExpense} />
        </View>
      ))}
    </Surface>
  );
}

/** One structured result under an assistant reply: a metric, mini bars, or expense rows. */
export function BlockView({ block, currency, onPressExpense }: BlockViewProps) {
  switch (block.type) {
    case "metric":
      return <MetricView block={block} />;
    case "bars":
      return <BarsView block={block} currency={currency} />;
    case "expenses":
      return <ExpensesView block={block} onPressExpense={onPressExpense} />;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  metric: { gap: tokens.space[1] },
  bars: { gap: tokens.space[3] },
  barRow: { gap: tokens.space[1] },
  barLabels: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  track: { height: 6, borderRadius: tokens.radius.pill, overflow: "hidden" },
  fill: { height: 6, borderRadius: tokens.radius.pill },
  more: { minHeight: 44, justifyContent: "center" },
  expenses: { paddingHorizontal: tokens.space[4] },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
});
