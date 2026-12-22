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
import { Home, MessageCircle, Plus, Receipt, User, type LucideIcon } from "lucide-react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { useReducedMotion } from "../design/useReducedMotion";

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

/** Floating pill tab bar: Home, Activity, [+], Ask, Profile. */
export function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();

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
      accessibilityLabel="Add expense"
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        navigation.getParent()?.navigate("Capture" as never);
      }}
      style={[styles.plus, { backgroundColor: c.accent }]}
    >
      <Plus size={26} strokeWidth={2} color={c.onAccent} />
    </Pressable>
  );

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={[styles.bar, { backgroundColor: c.surfaceRaised, borderColor: c.line }]}>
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
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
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
    shadowColor: "#000",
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
});
