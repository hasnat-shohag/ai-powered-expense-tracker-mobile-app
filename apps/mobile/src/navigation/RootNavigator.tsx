import { useEffect } from "react";
import { View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { Expense } from "@expense/shared";
import { Construction } from "lucide-react-native";
import { useState } from "react";
import { CaptureScreen } from "../screens/capture/CaptureScreen";
import { DraftScreen } from "../screens/draft/DraftScreen";
import { EditExpenseScreen } from "../screens/edit/EditExpenseScreen";
import { InsightsScreen } from "../screens/insights/InsightsScreen";
import { AccountScreen } from "../screens/account/AccountScreen";
import { SubscriptionScreen } from "../screens/subscription/SubscriptionScreen";
import { Gallery } from "../features/dev/Gallery";
import { getExpenseById } from "../db/expenses";
import { useTheme } from "../design/theme";
import { EmptyState, Skeleton } from "../ui";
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
  return <DraftScreen draft={route.params.draft} onCancel={done} onSaved={done} />;
}

function ExpenseRoute({ navigation, route }: Props<"Expense">) {
  const { c } = useTheme();
  const [expense, setExpense] = useState<Expense | null>(null);
  const [missing, setMissing] = useState(false);
  const { id } = route.params;

  useEffect(() => {
    let alive = true;
    getExpenseById(id)
      .then((e) => {
        if (!alive) return;
        if (e && !e.deletedAt) setExpense(e);
        else setMissing(true);
      })
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (missing) navigation.goBack();
  }, [missing, navigation]);

  if (!expense) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 20, gap: 12, paddingTop: 48 }}>
        <Skeleton height={32} width="50%" />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </View>
    );
  }
  return <EditExpenseScreen expense={expense} onClose={() => navigation.goBack()} />;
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
