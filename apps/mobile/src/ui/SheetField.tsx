import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import type { ComponentType } from "react";
import {
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from "react-native";
import { fontFamily } from "../design/fonts";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Text } from "./Text";

export type SheetFieldProps = {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Inline error under the field; also marks the border negative. */
  error?: string | null;
  maxLength?: number;
  /** Optional help line under the field (hidden while an error shows). */
  hint?: string;
  /** Default "none" (codes, amounts). Use "words" for names. */
  autoCapitalize?: TextInputProps["autoCapitalize"];
};

type InputComponent = ComponentType<TextInputProps>;

function Field({
  input: Input,
  fill,
  ...p
}: SheetFieldProps & { input: InputComponent; fill: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.wrap, fill && styles.fill]}>
      <Text variant="label" tone="muted">
        {p.label}
      </Text>
      <Input
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={p.placeholder}
        placeholderTextColor={c.textMuted}
        keyboardType={p.keyboardType}
        maxLength={p.maxLength}
        autoCorrect={false}
        autoCapitalize={p.autoCapitalize ?? "none"}
        accessibilityLabel={p.label}
        accessibilityHint={p.error ?? p.hint}
        selectionColor={c.text}
        style={[
          styles.input,
          {
            color: c.text,
            backgroundColor: c.bg,
            borderColor: p.error ? c.negative : c.line,
            fontFamily: fontFamily["400"],
          },
        ]}
      />
      {p.error ? (
        <Text variant="caption" tone="negative">
          {p.error}
        </Text>
      ) : p.hint ? (
        <Text variant="caption" tone="muted">
          {p.hint}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Labelled text field for use inside a Sheet (follows the keyboard). Fills its
 * row, so two can sit side by side.
 */
export function SheetField(props: SheetFieldProps) {
  return <Field {...props} fill input={BottomSheetTextInput as unknown as InputComponent} />;
}

/** The same labelled field for a regular screen (outside any Sheet). */
export function TextField(props: SheetFieldProps) {
  return <Field {...props} fill={false} input={TextInput} />;
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.space[1] },
  fill: { flex: 1 },
  input: {
    minHeight: 48,
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: tokens.type.body.fontSize,
    fontVariant: ["tabular-nums"],
  },
});
