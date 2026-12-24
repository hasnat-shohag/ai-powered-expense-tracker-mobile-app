import { StyleSheet, View } from "react-native";
import Trash2 from "lucide-react-native/icons/trash";
import type { Expense } from "@expense/shared";
import { tokens } from "../../design/tokens";
import { IconButton, Surface, Text } from "../../ui";
import {
  AmountField,
  CategoryField,
  DateField,
  NoteField,
  PaymentField,
} from "../expense/ExpenseFields";
import type { RowErrors } from "./draftModel";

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
  const n = index + 1;
  return (
    <Surface style={styles.card}>
      <View style={styles.top}>
        <CategoryField
          value={item.category}
          error={errors.category}
          canonicalCategories={canonicalCategories}
          onPress={onPickCategory}
        />
        <IconButton icon={Trash2} label={`Remove expense ${n}`} onPress={onRemove} />
      </View>
      {errors.category ? (
        <Text variant="caption" tone="negative">
          {errors.category}
        </Text>
      ) : null}

      <AmountField
        amount={item.amount}
        currency={item.currency}
        label={`Amount for expense ${n}`}
        hint={errors.amount}
        onChange={(amount) => onChange({ amount })}
      />
      {errors.amount ? (
        <Text variant="caption" tone="negative">
          {errors.amount}
        </Text>
      ) : null}

      <NoteField value={item.note} label={`Note for expense ${n}`} onChange={(note) => onChange({ note })} />
      <DateField spentAt={item.spentAt} onPress={onPickDate} />
      <PaymentField value={item.paymentMethod} onChange={(paymentMethod) => onChange({ paymentMethod })} />
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { gap: tokens.space[3] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: tokens.space[2] },
});
