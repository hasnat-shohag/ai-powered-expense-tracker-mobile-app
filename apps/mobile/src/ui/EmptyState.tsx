import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Button, type ButtonVariant } from "./Button";
import { Text } from "./Text";

export type EmptyStateProps = {
  icon?: LucideIcon;
  title: string;
  body?: string;
  /** One action. Default variant `secondary`. */
  action?: { label: string; onPress: () => void; variant?: ButtonVariant };
  style?: StyleProp<ViewStyle>;
};

/** Left-aligned, quiet empty state: icon tile, short title, one line, one action. */
export function EmptyState({ icon: Icon, title, body, action, style }: EmptyStateProps) {
  const { c } = useTheme();
  return (
    <View style={[styles.wrap, style]}>
      {Icon ? (
        <View style={[styles.tile, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Icon size={24} color={c.textMuted} strokeWidth={1.75} />
        </View>
      ) : null}
      <Text variant="heading">{title}</Text>
      {body ? (
        <Text variant="body" tone="muted">
          {body}
        </Text>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant={action.variant ?? "secondary"}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: tokens.space[8], gap: tokens.space[2] },
  tile: {
    width: 48,
    height: 48,
    borderRadius: tokens.radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: tokens.space[2],
  },
  action: { marginTop: tokens.space[3] },
});
