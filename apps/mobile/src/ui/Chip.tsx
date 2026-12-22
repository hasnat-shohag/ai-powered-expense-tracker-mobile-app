import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Text } from "./Text";

export type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Count badge; hidden when undefined/null. */
  count?: number | null;
  /** Leading lucide icon. */
  icon?: LucideIcon;
  /** Leading color dot (e.g. a category color from categoryColor()). */
  dot?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Selectable filter pill. Selected = accent fill. 36pt visual, 44pt target. */
export function Chip({
  label,
  selected = false,
  onPress,
  count,
  icon: Icon,
  dot,
  disabled = false,
  style,
}: ChipProps) {
  const { c } = useTheme();
  const fg = selected ? c.onAccent : c.text;
  const hasCount = typeof count === "number" && Number.isFinite(count);
  const a11yLabel = hasCount ? `${label}, ${count}` : label;
  const chipStyle = [
    styles.chip,
    {
      backgroundColor: selected ? c.accent : c.surface,
      borderColor: selected ? c.accent : c.line,
    },
  ];

  const content = (
    <>
      {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      {Icon ? <Icon size={16} color={fg} strokeWidth={1.75} /> : null}
      <Text variant="label" color={fg} numberOfLines={1}>
        {label}
      </Text>
      {hasCount ? (
        <View style={[styles.badge, { backgroundColor: selected ? c.onAccent : c.bg }]}>
          <Text variant="caption" weight="600" tabular color={selected ? c.accent : c.textMuted}>
            {String(count)}
          </Text>
        </View>
      ) : null}
    </>
  );

  // Static chip (no onPress): a plain labelled view, not a button.
  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={a11yLabel}
        accessibilityState={selected ? { selected } : undefined}
        style={[chipStyle, disabled && styles.dim, style]}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        chipStyle,
        { opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dim: { opacity: 0.4 },
  badge: {
    minWidth: 20,
    paddingHorizontal: 6,
    borderRadius: tokens.radius.pill,
    alignItems: "center",
  },
});
