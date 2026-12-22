import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, Chip, Sheet, Text } from "../../ui";
import { SheetField } from "../activity/SheetField";
import { sameText } from "./draftModel";

export type CategorySheetProps = {
  open: boolean;
  /** The row's current category ("" when none). */
  value: string;
  /** Ordered options (canonical first), from categoryOptions(). */
  options: string[];
  canonicalCategories: string[];
  onPick: (category: string) => void;
  onClose: () => void;
};

/** Category picker: existing categories as chips, then a free-text new one. */
export function CategorySheet({
  open,
  value,
  options,
  canonicalCategories,
  onPick,
  onClose,
}: CategorySheetProps) {
  const { mode } = useTheme();
  const [custom, setCustom] = useState("");

  useEffect(() => {
    if (open) setCustom("");
  }, [open]);

  const useCustom = () => {
    const v = custom.trim();
    if (v) onPick(v);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Category">
      {options.length > 0 ? (
        <ScrollView style={styles.options} contentContainerStyle={styles.chips}>
          {options.map((o) => (
            <Chip
              key={o}
              label={o}
              dot={categoryColor(o, mode, canonicalCategories).fg}
              selected={sameText(o, value)}
              onPress={() => onPick(o)}
            />
          ))}
        </ScrollView>
      ) : (
        <Text variant="body" tone="muted" style={styles.none}>
          No categories yet. Add one below.
        </Text>
      )}
      <View style={styles.newRow}>
        <SheetField
          label="New category"
          value={custom}
          onChangeText={setCustom}
          placeholder="e.g. Groceries"
          maxLength={40}
        />
      </View>
      <Button
        label="Use this category"
        variant="secondary"
        onPress={useCustom}
        disabled={!custom.trim()}
        fullWidth
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  options: { maxHeight: 240, marginBottom: tokens.space[4] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  none: { marginBottom: tokens.space[4] },
  newRow: { flexDirection: "row", marginBottom: tokens.space[3] },
});
