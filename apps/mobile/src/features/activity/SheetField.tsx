import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { StyleSheet, View, type KeyboardTypeOptions } from "react-native";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Text } from "../../ui";

export type SheetFieldProps = {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Inline error under the field; also marks the border negative. */
  error?: string | null;
  maxLength?: number;
};

/** Labelled text field for use inside a Sheet (follows the keyboard). */
export function SheetField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  error,
  maxLength,
}: SheetFieldProps) {
  const { c } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <BottomSheetTextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        selectionColor={c.text}
        style={[
          styles.input,
          {
            color: c.text,
            backgroundColor: c.bg,
            borderColor: error ? c.negative : c.line,
            fontFamily: fontFamily["400"],
          },
        ]}
      />
      {error ? (
        <Text variant="caption" tone="negative">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: tokens.space[1] },
  input: {
    minHeight: 48,
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: tokens.type.body.fontSize,
    fontVariant: ["tabular-nums"],
  },
});
