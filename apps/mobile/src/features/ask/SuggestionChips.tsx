import { StyleSheet, View } from "react-native";
import { tokens } from "../../design/tokens";
import { Chip } from "../../ui";

export type SuggestionChipsProps = {
  suggestions: string[];
  onPick: (text: string) => void;
  disabled?: boolean;
};

/** Starter questions for an empty conversation. Tapping one sends it. */
export function SuggestionChips({ suggestions, onPick, disabled = false }: SuggestionChipsProps) {
  return (
    <View style={styles.wrap}>
      {suggestions.map((s) => (
        <Chip key={s} label={s} onPress={() => onPick(s)} disabled={disabled} style={styles.chip} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  chip: { minHeight: 44 },
});
