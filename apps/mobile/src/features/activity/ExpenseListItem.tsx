import { memo, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import type { Expense } from "@expense/shared";
import { Trash2 } from "lucide-react-native";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { expenseTitle, formatDay } from "../../format";
import { Amount, Text, hasText } from "../../ui";
import { categoryLabel } from "../shared/spend";
import { dhakaTime } from "./groupByDay";

export type ExpenseListItemProps = {
  expense: Expense;
  /** Show the date instead of the time (amount-sorted lists have no day headers). */
  showDate?: boolean;
  onPress: (e: Expense) => void;
  /** Swipe-to-delete handler. Omitted → a plain tappable row with no swipe. */
  onDelete?: (e: Expense) => void;
  /** Called when this row's actions open, so the list can close the previous one. */
  onSwipeOpen?: (row: SwipeableMethods) => void;
  /** Screen-edge horizontal padding. Off when the row sits inside a padded container. Default true. */
  inset?: boolean;
};

const ACTION_W = 88;

function ExpenseListItemImpl({
  expense: e,
  showDate = false,
  onPress,
  onDelete,
  onSwipeOpen,
  inset = true,
}: ExpenseListItemProps) {
  const { c, mode } = useTheme();
  const ref = useRef<SwipeableMethods>(null);

  const cat = categoryLabel(e.category);
  const title = hasText(expenseTitle(e)) ? expenseTitle(e) : cat;
  const when = showDate ? formatDay(e.spentAt) : dhakaTime(e.spentAt);
  // When there is no note the title already is the category.
  const parts = hasText(e.note) ? [cat, when] : [when];
  if (hasText(e.paymentMethod)) parts.push(e.paymentMethod);
  const subtitle = parts.join(" · ");
  const tone = categoryColor(e.category, mode);

  const renderRightActions = () => (
    <Pressable
      onPress={() => onDelete?.(e)}
      accessibilityRole="button"
      accessibilityLabel={`Delete ${title}`}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: c.negative, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Trash2 size={20} strokeWidth={1.75} color={mode === "dark" ? c.onAccent : c.surface} />
      <Text variant="label" color={mode === "dark" ? c.onAccent : c.surface}>
        Delete
      </Text>
    </Pressable>
  );

  const row = (
    <Pressable
      onPress={() => onPress(e)}
      accessibilityRole="button"
      accessibilityHint="Opens the expense"
      accessibilityActions={onDelete ? [{ name: "delete", label: "Delete" }] : undefined}
      onAccessibilityAction={(ev) => {
        if (ev.nativeEvent.actionName === "delete") onDelete?.(e);
      }}
      style={({ pressed }) => [
        styles.row,
        !inset && styles.flush,
        // The fill only matters as a cover over the swipe action.
        { backgroundColor: onDelete ? c.bg : "transparent", opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.tile, { backgroundColor: tone.bg }]}>
        <View style={[styles.dot, { backgroundColor: tone.fg }]} />
      </View>
      <View style={styles.main}>
        <Text variant="body" weight="500" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Amount value={e.amount} currency={e.currency} variant="body" weight="500" numberOfLines={1} />
    </Pressable>
  );

  if (!onDelete) return row;

  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={2}
      rightThreshold={ACTION_W / 2}
      overshootRight={false}
      renderRightActions={renderRightActions}
      onSwipeableWillOpen={() => {
        if (ref.current) onSwipeOpen?.(ref.current);
      }}
    >
      {row}
    </ReanimatedSwipeable>
  );
}

/** One expense row: category tile, title, category · time, amount. Swipe left to delete when `onDelete` is set. */
export const ExpenseListItem = memo(ExpenseListItemImpl);

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingHorizontal: tokens.space.inset,
    paddingVertical: tokens.space[2],
  },
  flush: { paddingHorizontal: 0 },
  tile: {
    width: 36,
    height: 36,
    borderRadius: tokens.radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  main: { flex: 1, gap: 2 },
  action: {
    width: ACTION_W,
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.space[1],
  },
});
