import { useCallback } from "react";
import { View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Construction } from "lucide-react-native";
import { CaptureScreen } from "../features/capture/CaptureScreen";
import { ReviewScreen } from "../features/review/ReviewScreen";
import { ExpenseSheet } from "../features/expense/ExpenseSheet";
import { InsightsScreen } from "../screens/insights/InsightsScreen";
import { AccountScreen } from "../screens/account/AccountScreen";
import { SubscriptionScreen } from "../screens/subscription/SubscriptionScreen";
import { Gallery } from "../features/dev/Gallery";
import { useTheme } from "../design/theme";
import { EmptyState } from "../ui";
import { Tabs } from "./Tabs";
import type { RootParams } from "./types";

const Stack = createNativeStackNavigator<RootParams>();

type Props<K extends keyof RootParams> = NativeStackScreenProps<RootParams, K>;

function CaptureRoute({ navigation }: Props<"Capture">) {
  return (
    <CaptureScreen
      onClose={() => navigation.goBack()}
      onDraftReady={(draft) => navigation.replace("Review", { draft })}
    />
  );
}

function ReviewRoute({ navigation, route }: Props<"Review">) {
  const done = () => navigation.navigate("Tabs", { screen: "Home" });
  return <ReviewScreen draft={route.params.draft} onDone={done} />;
}

function ExpenseRoute({ navigation, route }: Props<"Expense">) {
  const close = useCallback(() => navigation.goBack(), [navigation]);
  return <ExpenseSheet id={route.params.id} onClose={close} />;
}

function InsightsRoute({ navigation }: Props<"Insights">) {
  return <InsightsScreen onClose={() => navigation.goBack()} />;
}
function AccountRoute({ navigation }: Props<"Account">) {
  return <AccountScreen onClose={() => navigation.goBack()} />;
}
function SubscriptionRoute({ navigation }: Props<"Subscription">) {
  return <SubscriptionScreen onClose={() => navigation.goBack()} />;
}

/** Phase 5 builds the real admin screens. */
function AdminPlaceholder() {
  const { c } = useTheme();
  const nav = useNavigation();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: "center", padding: 20 }}>
      <EmptyState
        icon={Construction}
        title="Admin is coming soon"
        action={{ label: "Go back", onPress: () => nav.goBack() }}
      />
    </View>
  );
}

export function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Tabs" component={Tabs} />
      <Stack.Screen
        name="Capture"
        component={CaptureRoute}
        options={{ presentation: "fullScreenModal" }}
      />
      <Stack.Screen name="Review" component={ReviewRoute} options={{ presentation: "modal" }} />
      <Stack.Screen name="Expense" component={ExpenseRoute} options={{ presentation: "modal" }} />
      <Stack.Screen name="Insights" component={InsightsRoute} />
      <Stack.Screen name="Account" component={AccountRoute} />
      <Stack.Screen name="Subscription" component={SubscriptionRoute} />
      <Stack.Screen name="Admin" component={AdminPlaceholder} />
      <Stack.Screen name="AdminModels" component={AdminPlaceholder} />
      <Stack.Screen name="AdminKeys" component={AdminPlaceholder} />
      <Stack.Screen name="AdminUsers" component={AdminPlaceholder} />
      <Stack.Screen name="AdminApp" component={AdminPlaceholder} />
      {__DEV__ ? <Stack.Screen name="DevGallery" component={Gallery} /> : null}
    </Stack.Navigator>
  );
}
