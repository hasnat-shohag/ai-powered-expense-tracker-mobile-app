import { View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { MessageCircle } from "lucide-react-native";
import { HomeScreen } from "../features/home/HomeScreen";
import { ActivityScreen } from "../features/activity/ActivityScreen";
import { ProfileScreen } from "../features/profile/ProfileScreen";
import { EmptyState } from "../ui";
import { useTheme } from "../design/theme";
import { FloatingTabBar } from "./FloatingTabBar";
import { usePendingCount } from "./usePendingCount";
import type { TabParams } from "./types";

const Tab = createBottomTabNavigator<TabParams>();

// Interim placeholder until the Ask screen lands (Phase 6).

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

export function Tabs() {
  const nav = useNavigation();
  const pending = usePendingCount();
  return (
    <Tab.Navigator
      tabBar={(p) => <FloatingTabBar {...p} pendingCount={pending} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Activity" component={ActivityScreen} />
      <Tab.Screen name="Ask" component={AskRoute} />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        listeners={
          __DEV__
            ? { tabLongPress: () => nav.navigate("DevGallery") }
            : undefined
        }
      />
    </Tab.Navigator>
  );
}
