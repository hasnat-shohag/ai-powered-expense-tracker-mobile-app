import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Text } from "./Text";

export type ListRowProps = {
  title: string;
  /** Second line; omitted entirely when empty, null, or undefined. */
  subtitle?: string | null;
  /** Right-aligned value text; omitted when empty. */
  value?: string | null;
  /** Leading slot (icon tile, category dot, avatar). */
  leading?: ReactNode;
  /** Trailing slot, rendered after `value` (amount, switch, badge). */
  trailing?: ReactNode;
  onPress?: () => void;
  /** Show a chevron. Defaults to true when `onPress` is set and no trailing. */
  chevron?: boolean;
  /** Title in `negative` (destructive actions). */
  destructive?: boolean;
  /** Hairline divider under the row. */
  divider?: boolean;
  /**
   * Overrides the grouped label. Omit it to have the screen reader read the
   * row's own text, including `trailing` (e.g. the amount).
   */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/** True for a string worth rendering (never "", "undefined", or "null"). */
export function hasText(s: string | null | undefined): s is string {
  if (typeof s !== "string") return false;
  const t = s.trim();
  return t !== "" && t !== "undefined" && t !== "null";
}

/** One line item: leading · title/subtitle · value · trailing · chevron. Min 56pt. */
export function ListRow({
  title,
  subtitle,
  value,
  leading,
  trailing,
  onPress,
  chevron,
  destructive = false,
  divider = false,
  accessibilityLabel,
  style,
}: ListRowProps) {
  const { c } = useTheme();
  const showChevron = chevron ?? (!!onPress && !trailing);
  const rowStyle = [
    styles.row,
    divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  ];

  const content = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.main}>
        <Text variant="body" weight="500" tone={destructive ? "negative" : "default"} numberOfLines={1}>
          {title}
        </Text>
        {hasText(subtitle) ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {hasText(value) ? (
        <Text variant="body" tone="muted" tabular numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {showChevron ? <ChevronRight size={20} color={c.textMuted} strokeWidth={1.75} /> : null}
    </>
  );

  // No default label: the row groups its children, so the screen reader reads
  // title, subtitle, value and trailing content (e.g. an Amount) together.
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel} style={[rowStyle, style]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [rowStyle, { opacity: pressed ? 0.7 : 1 }, style]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingVertical: tokens.space[2],
  },
  leading: { alignItems: "center", justifyContent: "center" },
  main: { flex: 1, gap: 2 },
});
