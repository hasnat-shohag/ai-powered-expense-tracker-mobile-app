import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import Home from "lucide-react-native/icons/house";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Plus from "lucide-react-native/icons/plus";
import Receipt from "lucide-react-native/icons/receipt";
import User from "lucide-react-native/icons/user";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { useReducedMotion } from "../design/useReducedMotion";
import { Text } from "../ui";
import { useKeyboardVisible } from "./useKeyboardVisible";

const ICONS: Record<string, LucideIcon> = {
  Home,
  Activity: Receipt,
  Ask: MessageCircle,
  Profile: User,
};
const LABELS: Record<string, string> = {
  Home: "Home",
  Activity: "Activity",
  Ask: "Ask",
  Profile: "Profile",
};

function TabButton({
  name,
  focused,
  onPress,
  onLongPress,
}: {
  name: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const p = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    p.value = reduced ? (focused ? 1 : 0) : withSpring(focused ? 1 : 0, tokens.motion.spring);
  }, [focused, reduced, p]);

  const pill = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: 0.7 + 0.3 * p.value }],
  }));

  const Icon = ICONS[name] ?? Home;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={LABELS[name] ?? name}
      onPress={onPress}
      onLongPress={onLongPress}
      hitSlop={4}
      style={styles.tab}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.pill, { backgroundColor: c.accent + "26" }, pill]}
      />
      <Icon size={22} strokeWidth={1.75} color={focused ? c.accent : c.textMuted} />
    </Pressable>
  );
}

export type FloatingTabBarProps = BottomTabBarProps & {
  /** Captures waiting to be parsed; shown as a pill on +, hidden at 0. */
  pendingCount?: number;
};

/** Floating pill tab bar: Home, Activity, [+], Ask, Profile. */
export function FloatingTabBar({ state, navigation, pendingCount = 0 }: FloatingTabBarProps) {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardVisible();

  const items = state.routes.map((route, index) => {
    const focused = state.index === index;
    return (
      <TabButton
        key={route.key}
        name={route.name}
        focused={focused}
        onPress={() => {
          const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !e.defaultPrevented) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            navigation.navigate(route.name as never);
          }
        }}
        onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
      />
    );
  });

  const plus = (
    <Pressable
      key="plus"
      accessibilityRole="button"
      accessibilityLabel={
        pendingCount > 0 ? `Add expense, ${pendingCount} waiting` : "Add expense"
      }
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        navigation.getParent()?.navigate("Capture" as never);
      }}
      style={[styles.plus, { backgroundColor: c.accent }]}
    >
      <Plus size={26} strokeWidth={2} color={c.onAccent} />
      {pendingCount > 0 ? (
        <View
          style={[styles.badge, { backgroundColor: c.text, borderColor: c.surfaceRaised }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="caption" weight="600" color={c.bg} tabular>
            {pendingCount > 99 ? "99+" : pendingCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );

  // Out of the way while typing (Ask composer, Activity search): with Android's
  // resize mode the bar would otherwise ride up on top of the keyboard.
  if (keyboardUp) return null;

  return (
    <View style={[styles.wrap, { backgroundColor: c.bg, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: c.surfaceRaised,
            borderColor: c.line,
            // Near-black in both modes (bg is near-black in dark, text in light).
            shadowColor: mode === "dark" ? c.bg : c.text,
          },
        ]}
      >
        {items.slice(0, 2)}
        {plus}
        {items.slice(2)}
      </View>
    </View>
  );
}

/** Space screens should reserve at the bottom so content clears the bar. */
export const TAB_BAR_HEIGHT = 88;

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 8, alignItems: "center" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 68,
    width: "90%",
    maxWidth: 420,
    paddingHorizontal: 8,
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 8,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  tab: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  pill: { borderRadius: tokens.radius.pill },
  plus: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
