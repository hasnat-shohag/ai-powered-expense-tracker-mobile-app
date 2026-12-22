import { useCallback, useState } from "react";
import { View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { MessageCircle } from "lucide-react-native";
import { HomeScreen } from "../screens/home/HomeScreen";
import { HistoryScreen } from "../screens/history/HistoryScreen";
import { SettingsScreen } from "../screens/settings/SettingsScreen";
import { EmptyState } from "../ui";
import { useTheme } from "../design/theme";
import { useReloadToken } from "./reload";
import { FloatingTabBar } from "./FloatingTabBar";
import type { TabParams } from "./types";

const Tab = createBottomTabNavigator<TabParams>();

// Interim wrappers: old screens mapped onto navigation (replaced in Phase 4).

function HomeRoute() {
  const nav = useNavigation();
  const external = useReloadToken();
  const [reload, setReload] = useState(0);
  // Refetch whenever Home regains focus (after capture/review/edit saves).
  useFocusEffect(useCallback(() => setReload((n) => n + 1), []));
  return (
    <HomeScreen
      reloadToken={reload + external}
      onAddExpense={() => nav.navigate("Capture")}
      onEditExpense={(e) => nav.navigate("Expense", { id: e.id })}
      onOpenSettings={() => nav.navigate("Tabs", { screen: "Profile" })}
      onOpenHistory={() => nav.navigate("Tabs", { screen: "Activity" })}
      onOpenInsights={() => nav.navigate("Insights", {})}
    />
  );
}

function ActivityRoute() {
  const nav = useNavigation();
  const external = useReloadToken();
  const [reload, setReload] = useState(0);
  useFocusEffect(useCallback(() => setReload((n) => n + 1), []));
  return (
    <HistoryScreen
      reloadToken={reload + external}
      onEditExpense={(e) => nav.navigate("Expense", { id: e.id })}
      onClose={() => nav.navigate("Tabs", { screen: "Home" })}
    />
  );
}

function AskRoute() {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: "center", padding: 20 }}>
      <EmptyState
        icon={MessageCircle}
        title="Ask is coming soon"
        body="Soon you can ask questions about your spending."
      />
    </View>
  );
}

function ProfileRoute() {
  const nav = useNavigation();
  return (
    <SettingsScreen
      onClose={() => nav.navigate("Tabs", { screen: "Home" })}
      onOpenAccount={() => nav.navigate("Account")}
      onOpenSubscription={() => nav.navigate("Subscription")}
    />
  );
}

export function Tabs() {
  const nav = useNavigation();
  return (
    <Tab.Navigator
      tabBar={(p) => <FloatingTabBar {...p} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" component={HomeRoute} />
      <Tab.Screen name="Activity" component={ActivityRoute} />
      <Tab.Screen name="Ask" component={AskRoute} />
      <Tab.Screen
        name="Profile"
        component={ProfileRoute}
        listeners={
          __DEV__
            ? { tabLongPress: () => nav.navigate("DevGallery") }
            : undefined
        }
      />
    </Tab.Navigator>
  );
}
