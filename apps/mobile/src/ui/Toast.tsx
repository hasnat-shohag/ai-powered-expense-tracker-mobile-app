import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { useReducedMotion } from "../design/useReducedMotion";
import { Text } from "./Text";

export type ToastProps = {
  /** Message to show; null/empty hides the toast. */
  message: string | null;
  /** Optional single action, e.g. Undo. */
  action?: { label: string; onPress: () => void };
  /** Distance from the bottom of the screen (clear the tab bar / footers). */
  bottom: number;
};

/**
 * Bottom toast, inverted colors so it reads on any surface. Announced politely
 * to screen readers. Timing (auto-hide) is owned by the caller.
 */
export function Toast({ message, action, bottom }: ToastProps) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const visible = typeof message === "string" && message.trim() !== "";

  // Android reads accessibilityLiveRegion; iOS needs an explicit announcement.
  const actionLabel = action?.label;
  useEffect(() => {
    if (visible && Platform.OS === "ios" && message) {
      AccessibilityInfo.announceForAccessibility(
        actionLabel ? `${message}. ${actionLabel} available.` : message,
      );
    }
  }, [visible, message, actionLabel]);

  // The wrapper stays mounted so the toast's exit animation can play.
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      {visible ? (
        <Animated.View
          entering={
            reduced
              ? undefined
              : FadeInDown.springify()
                  .damping(tokens.motion.spring.damping)
                  .stiffness(tokens.motion.spring.stiffness)
          }
          exiting={reduced ? undefined : FadeOut.duration(tokens.motion.exitMs)}
          accessibilityLiveRegion="polite"
          style={[styles.toast, { backgroundColor: c.text }]}
        >
          <Text variant="body" color={c.bg} numberOfLines={2} style={styles.message}>
            {message}
          </Text>
          {action ? (
            <Pressable
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              hitSlop={4}
              style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text variant="body" weight="600" color={c.bg}>
                {action.label}
              </Text>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  toast: {
    width: "90%",
    maxWidth: 420,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingLeft: tokens.space[4],
    paddingRight: tokens.space[2],
    borderRadius: tokens.radius.md,
  },
  message: { flex: 1, paddingVertical: tokens.space[3] },
  action: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: tokens.space[3],
    alignItems: "center",
    justifyContent: "center",
  },
});
