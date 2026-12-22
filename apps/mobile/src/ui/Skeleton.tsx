import { useEffect } from "react";
import type { DimensionValue, StyleProp, ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { useReducedMotion } from "../design/useReducedMotion";

export type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  /** Radius token or points. Default `sm`. */
  radius?: keyof typeof tokens.radius | number;
  style?: StyleProp<ViewStyle>;
};

/** Loading placeholder block. Pulses gently; static under reduce motion. */
export function Skeleton({ width = "100%", height = 16, radius = "sm", style }: SkeletonProps) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const o = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      cancelAnimation(o);
      o.value = 1;
      return;
    }
    o.value = withRepeat(withTiming(0.5, { duration: 800 }), -1, true);
    return () => cancelAnimation(o);
  }, [reduced, o]);

  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  const r = typeof radius === "number" ? radius : tokens.radius[radius];

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: r, backgroundColor: c.line }, pulse, style]}
    />
  );
}
