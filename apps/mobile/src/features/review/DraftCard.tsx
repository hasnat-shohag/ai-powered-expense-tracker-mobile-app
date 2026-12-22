import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { CalendarClock, ChevronDown, Plus, Trash2 } from "lucide-react-native";
import type { Expense } from "@expense/shared";
import { categoryColor } from "../../design/categoryColor";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { parseAmount } from "../../lib/amount";
import { Chip, IconButton, Surface, Text } from "../../ui";
import {
  amountText,
  currencyPrefix,
  dateLabel,
  NOTE_MAX,
  PAYMENT_METHODS,
  sameText,
  togglePayment,
  type RowErrors,
} from "./draftModel";

export type DraftPatch = Partial<Pick<Expense, "amount" | "category" | "note" | "paymentMethod" | "spentAt">>;

export type DraftCardProps = {
  item: Expense;
  index: number;
  errors: RowErrors;
  onChange: (patch: DraftPatch) => void;
  onRemove: () => void;
  onPickCategory: () => void;
  onPickDate: () => void;
  canonicalCategories?: string[];
};

/**
 * One parsed row, editable in place: large amount, category chip (opens the
 * picker), note, date (opens the date sheet), and payment behind "+ Payment".
 * The LLM's values are a draft; every field can be corrected.
 */
export function DraftCard({
  item,
  index,
  errors,
  onChange,
  onRemove,
  onPickCategory,
  onPickDate,
  canonicalCategories = [],
}: DraftCardProps) {
  const { c, mode } = useTheme();
  // Local text so a half-typed "12." is not collapsed by the numeric parse.
  const [amountStr, setAmountStr] = useState(() => amountText(item.amount));
  const [showPayment, setShowPayment] = useState(item.paymentMethod !== null);
  const n = index + 1;
  const category = item.category.trim();
  const dot = category ? categoryColor(category, mode, canonicalCategories).fg : undefined;
  const methods = [...PAYMENT_METHODS] as string[];
  if (item.paymentMethod && !methods.some((m) => sameText(m, item.paymentMethod))) {
    methods.push(item.paymentMethod);
  }

  return (
    <Surface style={styles.card}>
      <View style={styles.top}>
        <Pressable
          onPress={onPickCategory}
          accessibilityRole="button"
          accessibilityLabel={category ? `Category ${category}. Change` : "Pick a category"}
          hitSlop={4}
          style={({ pressed }) => [
            styles.categoryChip,
            {
              backgroundColor: c.bg,
              borderColor: errors.category ? c.negative : c.line,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
          <Text variant="label" tone={category ? "default" : "muted"} numberOfLines={1} style={styles.shrink}>
            {category || "Pick a category"}
          </Text>
          <ChevronDown size={16} color={c.textMuted} strokeWidth={1.75} />
        </Pressable>
        <IconButton icon={Trash2} label={`Remove expense ${n}`} onPress={onRemove} />
      </View>
      {errors.category ? (
        <Text variant="caption" tone="negative">
          {errors.category}
        </Text>
      ) : null}

      <View style={styles.amountRow}>
        <Text variant="title" tone="muted" tabular style={styles.prefix}>
          {currencyPrefix(item.currency)}
        </Text>
        <TextInput
          value={amountStr}
          onChangeText={(t) => {
            setAmountStr(t);
            onChange({ amount: parseAmount(t) });
          }}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={c.textMuted}
          selectionColor={c.text}
          accessibilityLabel={`Amount for expense ${n}`}
          accessibilityHint={errors.amount}
          style={[styles.amount, { color: c.text, fontFamily: fontFamily["600"] }]}
        />
      </View>
      {errors.amount ? (
        <Text variant="caption" tone="negative">
          {errors.amount}
        </Text>
      ) : null}

      <TextInput
        value={item.note}
        onChangeText={(t) => onChange({ note: t.slice(0, NOTE_MAX) })}
        maxLength={NOTE_MAX}
        placeholder="Add a note"
        placeholderTextColor={c.textMuted}
        selectionColor={c.text}
        multiline
        accessibilityLabel={`Note for expense ${n}`}
        style={[
          styles.note,
          { color: c.text, borderColor: c.line, fontFamily: fontFamily["400"] },
        ]}
      />

      <Pressable
        onPress={onPickDate}
        accessibilityRole="button"
        accessibilityLabel={`Date ${dateLabel(item.spentAt)}. Change`}
        style={({ pressed }) => [styles.dateRow, { opacity: pressed ? 0.7 : 1 }]}
      >
        <CalendarClock size={20} color={c.textMuted} strokeWidth={1.75} />
        <Text variant="body" tabular style={styles.grow}>
          {dateLabel(item.spentAt)}
        </Text>
        <Text variant="label" tone="muted">
          Change
        </Text>
      </Pressable>

      {showPayment ? (
        <View style={styles.payment}>
          <Text variant="label" tone="muted">
            Payment
          </Text>
          <View style={styles.chips}>
            {methods.map((m) => (
              <Chip
                key={m}
                label={m}
                selected={sameText(item.paymentMethod, m)}
                onPress={() => onChange({ paymentMethod: togglePayment(item.paymentMethod, m) })}
              />
            ))}
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => setShowPayment(true)}
          accessibilityRole="button"
          accessibilityLabel="Add payment method"
          style={({ pressed }) => [styles.addPayment, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Plus size={16} color={c.textMuted} strokeWidth={1.75} />
          <Text variant="label" tone="muted">
            Payment
          </Text>
        </Pressable>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { gap: tokens.space[3] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: tokens.space[2] },
  categoryChip: {
    minHeight: 44,
    maxWidth: "80%",
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  shrink: { flexShrink: 1 },
  grow: { flex: 1 },
  amountRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[1] },
  prefix: { marginTop: 2 },
  amount: {
    flex: 1,
    minHeight: 52,
    fontSize: 40,
    letterSpacing: -1,
    paddingVertical: 0,
    fontVariant: ["tabular-nums"],
  },
  note: {
    minHeight: 44,
    paddingVertical: tokens.space[2],
    borderBottomWidth: StyleSheet.hairlineWidth,
    fontSize: tokens.type.body.fontSize,
    lineHeight: tokens.type.body.lineHeight,
    textAlignVertical: "top",
  },
  dateRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  payment: { gap: tokens.space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  addPayment: {
    minHeight: 44,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[1],
  },
});
