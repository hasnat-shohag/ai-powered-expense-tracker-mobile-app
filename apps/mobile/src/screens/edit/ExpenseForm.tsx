import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Expense } from "@expense/shared";
import { colors, space, type } from "../../theme";
import { formatDay } from "../../format";
import { parseAmount } from "../../lib/amount";
import { TextField } from "../../ui/controls";

const PAYMENT_METHODS = ["Cash", "bKash", "Card", "Bank", "Other"];

/** The editable fields of an expense (spentAt is shown read-only for now). */
export type ExpenseEdits = Pick<
  Expense,
  "amount" | "category" | "note" | "paymentMethod"
>;

/**
 * Controlled editor for one expense — the shared body of both the draft-review
 * row editor and the edit-existing-row screen. The parent owns the working
 * value; the form emits field patches. Amount is parsed leniently so a
 * half-typed number never crashes the field.
 */
export function ExpenseForm({
  value,
  onChange,
}: {
  value: Expense;
  onChange: (patch: Partial<ExpenseEdits>) => void;
}) {
  return (
    <View style={styles.form}>
      <TextField
        label="Amount (৳)"
        value={value.amount ? String(value.amount) : ""}
        onChangeText={(t) => onChange({ amount: parseAmount(t) })}
        keyboardType="numeric"
        placeholder="0"
      />
      <TextField
        label="Category"
        value={value.category}
        onChangeText={(t) => onChange({ category: t })}
        placeholder="e.g. Food"
      />
      <TextField
        label="Note (optional)"
        value={value.note}
        onChangeText={(t) => onChange({ note: t.slice(0, 280) })}
        placeholder="e.g. Lunch with team"
        multiline
      />
      <View>
        <Text style={styles.dateLabel}>Payment (optional)</Text>
        <View style={styles.chips}>
          {PAYMENT_METHODS.map((m) => {
            const on = value.paymentMethod?.toLowerCase() === m.toLowerCase();
            return (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ paymentMethod: on ? null : m })}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{m}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.dateRow}>
        <Text style={styles.dateLabel}>Spent</Text>
        <Text style={styles.dateValue}>{formatDay(value.spentAt)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.gap },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: "#F3F4F6",
  },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontFamily: type.body.fontFamily, fontSize: 14, color: "#374151" },
  chipTextOn: { color: "#FFFFFF" },
  dateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
  },
  dateLabel: { ...type.label, color: colors.muted },
  dateValue: { fontFamily: type.body.fontFamily, fontSize: 14, color: colors.ink },
});
