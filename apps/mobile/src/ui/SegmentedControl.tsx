import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { useReducedMotion } from "../design/useReducedMotion";
import { Text } from "./Text";

export type SegmentOption<T extends string> = { value: T; label: string };

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Label for the group as a whole. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

const PAD = 3;

/**
 * Equal-width segments with an accent thumb that springs to the selection
 * (jumps under reduce motion).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
}: SegmentedControlProps<T>) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const n = Math.max(1, options.length);
  const segW = width > 0 ? (width - PAD * 2) / n : 0;
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const x = useSharedValue(0);

  useEffect(() => {
    const to = index * segW;
    x.value = reduced ? to : withSpring(to, tokens.motion.spring);
  }, [index, segW, reduced, x]);

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: c.surface, borderColor: c.line }, style]}
    >
      {segW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, { width: segW, backgroundColor: c.accent }, thumbStyle]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            style={styles.segment}
          >
            <Text variant="label" color={selected ? c.onAccent : c.textMuted} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: PAD,
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    position: "absolute",
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: tokens.radius.pill,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: tokens.space[2],
  },
});
