import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { HomeScreen } from "../features/home/HomeScreen";
import { ActivityScreen } from "../features/activity/ActivityScreen";
import { ProfileScreen } from "../features/profile/ProfileScreen";
import { AskScreen } from "../features/ask/AskScreen";
import { FloatingTabBar } from "./FloatingTabBar";
import { usePendingCount } from "./usePendingCount";
import type { TabParams } from "./types";

const Tab = createBottomTabNavigator<TabParams>();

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
      <Tab.Screen name="Ask" component={AskScreen} />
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
