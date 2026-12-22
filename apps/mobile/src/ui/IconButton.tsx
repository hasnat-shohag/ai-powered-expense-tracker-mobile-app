import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";

export type IconButtonVariant = "plain" | "filled" | "accent";

export type IconButtonProps = {
  icon: LucideIcon;
  /** Required: becomes the accessibilityLabel of the icon-only control. */
  label: string;
  onPress: () => void;
  /** `plain` (no fill), `filled` (surfaceRaised + hairline), `accent`. */
  variant?: IconButtonVariant;
  /** Icon glyph size. Default 20. */
  size?: 20 | 24;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

const BOX = 44;

/** Icon-only button with a 44x44 touch target. */
export function IconButton({
  icon: Icon,
  label,
  onPress,
  variant = "plain",
  size = 20,
  disabled = false,
  style,
}: IconButtonProps) {
  const { c } = useTheme();
  const bg =
    variant === "accent" ? c.accent : variant === "filled" ? c.surfaceRaised : "transparent";
  const fg = variant === "accent" ? c.onAccent : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.box,
        {
          backgroundColor: bg,
          borderColor: variant === "filled" ? c.line : "transparent",
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Icon size={size} color={fg} strokeWidth={1.75} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: BOX,
    height: BOX,
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
});
