import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Plus from "lucide-react-native/icons/plus";
import { categoryColor } from "../../design/categoryColor";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { parseAmount } from "../../lib/amount";
import { Chip, Text } from "../../ui";
import {
  amountText,
  currencyPrefix,
  dateLabel,
  NOTE_MAX,
  PAYMENT_METHODS,
  sameText,
  togglePayment,
} from "../review/draftModel";

/**
 * Field pieces shared by the Review draft card and the expense sheet's edit
 * mode. Each is a controlled input over one expense field; the owner decides
 * where errors and pickers live.
 */

export function CategoryField({
  value,
  error,
  canonicalCategories = [],
  onPress,
}: {
  value: string;
  error?: string;
  canonicalCategories?: string[];
  onPress: () => void;
}) {
  const { c, mode } = useTheme();
  const category = value.trim();
  const dot = category ? categoryColor(category, mode, canonicalCategories).fg : undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={category ? `Category ${category}. Change` : "Pick a category"}
      hitSlop={4}
      style={({ pressed }) => [
        styles.categoryChip,
        {
          backgroundColor: c.bg,
          borderColor: error ? c.negative : c.line,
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
  );
}

export function AmountField({
  amount,
  currency,
  label,
  hint,
  onChange,
}: {
  amount: number;
  currency: string;
  label: string;
  hint?: string;
  onChange: (n: number) => void;
}) {
  const { c } = useTheme();
  // Local text so a half-typed "12." is not collapsed by the numeric parse.
  const [text, setText] = useState(() => amountText(amount));
  return (
    <View style={styles.amountRow}>
      <Text variant="title" tone="muted" tabular style={styles.prefix}>
        {currencyPrefix(currency)}
      </Text>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          onChange(parseAmount(t));
        }}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={c.textMuted}
        selectionColor={c.text}
        accessibilityLabel={label}
        accessibilityHint={hint}
        style={[styles.amount, { color: c.text, fontFamily: fontFamily["600"] }]}
      />
    </View>
  );
}

export function NoteField({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (t: string) => void;
}) {
  const { c } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={(t) => onChange(t.slice(0, NOTE_MAX))}
      maxLength={NOTE_MAX}
      placeholder="Add a note"
      placeholderTextColor={c.textMuted}
      selectionColor={c.text}
      multiline
      accessibilityLabel={label}
      style={[styles.note, { color: c.text, borderColor: c.line, fontFamily: fontFamily["400"] }]}
    />
  );
}

export function DateField({ spentAt, onPress }: { spentAt: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Date ${dateLabel(spentAt)}. Change`}
      style={({ pressed }) => [styles.dateRow, { opacity: pressed ? 0.7 : 1 }]}
    >
      <CalendarClock size={20} color={c.textMuted} strokeWidth={1.75} />
      <Text variant="body" tabular style={styles.grow}>
        {dateLabel(spentAt)}
      </Text>
      <Text variant="label" tone="muted">
        Change
      </Text>
    </Pressable>
  );
}

/** "+ Payment" until opened (or already set), then the method chips. */
export function PaymentField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (method: string | null) => void;
}) {
  const { c } = useTheme();
  const [show, setShow] = useState(value !== null);
  const methods = [...PAYMENT_METHODS] as string[];
  if (value && !methods.some((m) => sameText(m, value))) methods.push(value);

  if (!show) {
    return (
      <Pressable
        onPress={() => setShow(true)}
        accessibilityRole="button"
        accessibilityLabel="Add payment method"
        style={({ pressed }) => [styles.addPayment, { opacity: pressed ? 0.7 : 1 }]}
      >
        <Plus size={16} color={c.textMuted} strokeWidth={1.75} />
        <Text variant="label" tone="muted">
          Payment
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.payment}>
      <Text variant="label" tone="muted">
        Payment
      </Text>
      <View style={styles.chips}>
        {methods.map((m) => (
          <Chip
            key={m}
            label={m}
            selected={sameText(value, m)}
            onPress={() => onChange(togglePayment(value, m))}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
