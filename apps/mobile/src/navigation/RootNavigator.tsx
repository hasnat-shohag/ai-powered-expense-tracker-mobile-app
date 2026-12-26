import { useCallback } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppConfig } from "../api/appConfig";
import { AdminHome } from "../features/admin/AdminHome";
import { AppSettingsScreen } from "../features/admin/AppSettingsScreen";
import { KeysScreen } from "../features/admin/KeysScreen";
import { ModelsScreen } from "../features/admin/ModelsScreen";
import { SystemScreen } from "../features/admin/SystemScreen";
import { UsersScreen } from "../features/admin/UsersScreen";
import { CaptureScreen } from "../features/capture/CaptureScreen";
import { ReviewScreen } from "../features/review/ReviewScreen";
import { ExpenseSheet } from "../features/expense/ExpenseSheet";
import { InsightsScreen } from "../features/insights/InsightsScreen";
import { AccountScreen } from "../features/profile/AccountScreen";
import { SubscriptionScreen } from "../features/profile/SubscriptionScreen";
import { SmsSetupScreen } from "../features/sms/SmsSetupScreen";
import { useShareIntake } from "../features/sms/useShareIntake";
import { Gallery } from "../features/dev/Gallery";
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
  const { categories } = useAppConfig();
  const done = () => navigation.navigate("Tabs", { screen: "Home" });
  return <ReviewScreen draft={route.params.draft} onDone={done} canonicalCategories={categories} />;
}

function ExpenseRoute({ navigation, route }: Props<"Expense">) {
  const { categories } = useAppConfig();
  const close = useCallback(() => navigation.goBack(), [navigation]);
  return <ExpenseSheet id={route.params.id} onClose={close} canonicalCategories={categories} />;
}

function AccountRoute({ navigation }: Props<"Account">) {
  return <AccountScreen onClose={() => navigation.goBack()} />;
}
function SubscriptionRoute({ navigation }: Props<"Subscription">) {
  return <SubscriptionScreen onClose={() => navigation.goBack()} />;
}
function SmsSetupRoute({ navigation }: Props<"SmsSetup">) {
  return <SmsSetupScreen onClose={() => navigation.goBack()} />;
}

export function RootNavigator() {
  useShareIntake();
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
      <Stack.Screen name="Insights" component={InsightsScreen} />
      <Stack.Screen name="Account" component={AccountRoute} />
      <Stack.Screen name="Subscription" component={SubscriptionRoute} />
      <Stack.Screen name="SmsSetup" component={SmsSetupRoute} />
      <Stack.Screen name="Admin" component={AdminHome} />
      <Stack.Screen name="AdminModels" component={ModelsScreen} />
      <Stack.Screen name="AdminKeys" component={KeysScreen} />
      <Stack.Screen name="AdminUsers" component={UsersScreen} />
      <Stack.Screen name="AdminApp" component={AppSettingsScreen} />
      <Stack.Screen name="AdminSystem" component={SystemScreen} />
      {__DEV__ ? <Stack.Screen name="DevGallery" component={Gallery} /> : null}
    </Stack.Navigator>
  );
}
