import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SubscriptionResponse } from "@expense/shared";
import { getSubscription } from "../../api/client";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatDay } from "../../format";
import { Button, ListRow, Skeleton, Surface, Text } from "../../ui";
import { ScreenHeader } from "./ScreenHeader";
import { accountErrorMessage } from "./useMe";

type Load =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: SubscriptionResponse };

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * Subscription / plan, read-only. Shows the current plan, status, billing
 * period (when a provider fills it in), and what the plan includes. Plan
 * changes are granted by an admin on the backend; there is no payment UI yet.
 */
export function SubscriptionScreen({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  const fetchSubscription = useCallback(async () => {
    setLoad({ kind: "loading" });
    try {
      setLoad({ kind: "ready", data: await getSubscription() });
    } catch (err) {
      setLoad({ kind: "error", message: accountErrorMessage(err) });
    }
  }, []);

  useEffect(() => {
    void fetchSubscription();
  }, [fetchSubscription]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScreenHeader title="Subscription" onBack={onClose} />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + tokens.space[6] }]}
      >
        {load.kind === "loading" ? (
          <>
            <Skeleton height={120} radius="lg" />
            <Skeleton height={232} radius="lg" />
          </>
        ) : null}
        {load.kind === "error" ? (
          <View style={styles.message}>
            <Text variant="body" tone="negative">
              {load.message}
            </Text>
            <Button label="Try again" variant="secondary" onPress={() => void fetchSubscription()} />
          </View>
        ) : null}
        {load.kind === "ready" ? <SubscriptionBody data={load.data} /> : null}
      </ScrollView>
    </View>
  );
}

function SubscriptionBody({ data }: { data: SubscriptionResponse }) {
  const { c } = useTheme();
  const { subscription: s, entitlements: e } = data;
  const caps: { label: string; value: string }[] = [
    {
      label: "Expenses per month",
      value: e.maxExpensesPerMonth == null ? "Unlimited" : String(e.maxExpensesPerMonth),
    },
    { label: "Voice capture", value: e.voiceCapture ? "Included" : "Not included" },
    { label: "Receipt photos", value: e.receiptImage ? "Included" : "Not included" },
    { label: "Insights", value: e.analytics ? "Included" : "Not included" },
  ];

  return (
    <>
      <Surface radius="lg" padded={tokens.space[5]} style={styles.plan}>
        <Text variant="label" tone="muted">
          Current plan
        </Text>
        <View style={styles.planHead}>
          <Text variant="title">{capitalize(s.plan)}</Text>
          <View style={[styles.status, { backgroundColor: c.surfaceRaised, borderColor: c.line }]}>
            <Text variant="label" tone="muted">
              {capitalize(s.status)}
            </Text>
          </View>
        </View>
        <Text variant="caption" tone="muted">
          {s.currentPeriodEnd
            ? `${s.cancelAtPeriodEnd ? "Ends" : "Renews"} ${formatDay(s.currentPeriodEnd)}`
            : "No billing period on the free plan."}
        </Text>
      </Surface>

      <View style={styles.section}>
        <Text variant="label" tone="muted" accessibilityRole="header">
          Plan includes
        </Text>
        <Surface radius="lg" padded={0} style={styles.group}>
          {caps.map((cap, i) => (
            <ListRow
              key={cap.label}
              title={cap.label}
              value={cap.value}
              divider={i < caps.length - 1}
            />
          ))}
        </Surface>
      </View>

      <Text variant="caption" tone="muted">
        Plan changes are managed by an administrator.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2], gap: tokens.space[6] },
  message: { gap: tokens.space[3] },
  plan: { gap: tokens.space[2] },
  planHead: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  status: {
    marginLeft: "auto",
    paddingVertical: tokens.space[1],
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  section: { gap: tokens.space[2] },
  group: { paddingHorizontal: tokens.space[4] },
});
