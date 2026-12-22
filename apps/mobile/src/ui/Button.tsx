import * as Haptics from "expo-haptics";
import type { LucideIcon } from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "../design/theme";
import { tokens, type ColorSet, type Mode } from "../design/tokens";
import { Text } from "./Text";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** Shows a spinner and blocks presses. */
  loading?: boolean;
  disabled?: boolean;
  /** Leading lucide icon. */
  icon?: LucideIcon;
  /** Stretch to the parent's width. Default false. */
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

type Palette = { bg: string; fg: string; border: string };

function palette(c: ColorSet, mode: Mode, v: ButtonVariant): Palette {
  switch (v) {
    case "primary":
      return { bg: c.accent, fg: c.onAccent, border: c.accent };
    case "secondary":
      return { bg: c.surfaceRaised, fg: c.text, border: c.line };
    case "ghost":
      return { bg: "transparent", fg: c.text, border: "transparent" };
    case "dangerGhost":
      return { bg: "transparent", fg: c.negative, border: "transparent" };
    case "danger":
      // Dark text on the light coral (dark mode); white-ish text on brick (light).
      return { bg: c.negative, fg: mode === "dark" ? c.onAccent : c.surface, border: c.negative };
  }
}

/** Pill button, 48pt tall. Primary and danger give a light haptic on press. */
export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  icon: Icon,
  fullWidth = false,
  accessibilityHint,
  style,
}: ButtonProps) {
  const { c, mode } = useTheme();
  const p = palette(c, mode, variant);
  const inactive = disabled || loading;

  const handlePress = () => {
    if (inactive) return;
    if (variant === "primary" || variant === "danger") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
          alignSelf: fullWidth ? "stretch" : "flex-start",
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={20} color={p.fg} strokeWidth={1.75} /> : null}
          <Text variant="heading" color={p.fg} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: tokens.space[5],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
});
