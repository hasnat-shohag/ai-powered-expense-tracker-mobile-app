import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import Cpu from "lucide-react-native/icons/cpu";
import KeyRound from "lucide-react-native/icons/key-round";
import Server from "lucide-react-native/icons/server";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import UsersRound from "lucide-react-native/icons/users-round";
import type { LucideIcon } from "lucide-react-native";
import type { AppSettings, ProviderKeyPublic } from "@expense/shared";
import { getAdminSettings, listKeys, testModel } from "../../api/admin";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, ListRow, Surface, Text } from "../../ui";
import {
  AdminScreen,
  ErrorBlock,
  getLastTest,
  LoadingBlocks,
  Section,
  setLastTest,
  useAdminResource,
  type LastTest,
} from "./AdminLayout";
import {
  aiStatus,
  keyCountLabel,
  modelLabel,
  MODEL_FIELD,
  PURPOSES,
  testResultLabel,
  testSummary,
} from "./adminModel";

type HomeData = { settings: AppSettings; keys: ProviderKeyPublic[] };

const fetchHome = async (): Promise<HomeData> => {
  const [settings, keys] = await Promise.all([getAdminSettings(), listKeys()]);
  return { settings, keys };
};

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { c } = useTheme();
  return <Icon size={20} color={c.textMuted} strokeWidth={1.75} />;
}

/**
 * Admin home: AI status, active key, models and the last test at a glance,
 * then the admin sections. Refreshes quietly whenever it comes back into view.
 */
export function AdminHome() {
  const nav = useNavigation();
  const { state, reload } = useAdminResource(fetchHome, { refetchOnFocus: true });
  const [last, setLast] = useState<LastTest | null>(getLastTest());
  const [testing, setTesting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setLast(getLastTest());
    }, []),
  );

  const runTest = useCallback(async () => {
    setTesting(true);
    try {
      const r = await testModel("parse");
      setLastTest("parse", r);
    } catch {
      setLastTest("parse", { ok: false, latencyMs: 0, model: "", error: "Could not reach the server." });
    } finally {
      setLast(getLastTest());
      setTesting(false);
    }
  }, []);

  return (
    <AdminScreen title="Admin">
      {state.kind === "loading" ? <LoadingBlocks heights={[320, 280]} /> : null}
      {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      {state.kind === "ready" ? (
        <>
          <AiCard data={state.data} last={last} testing={testing} onTest={() => void runTest()} />
          <Section title="Manage">
            <ListRow
              title="Models"
              subtitle="Parse, receipt and chat"
              leading={<RowIcon icon={Cpu} />}
              onPress={() => nav.navigate("AdminModels")}
              divider
            />
            <ListRow
              title="API keys"
              subtitle={keyCountLabel(state.data.keys.length)}
              leading={<RowIcon icon={KeyRound} />}
              onPress={() => nav.navigate("AdminKeys")}
              divider
            />
            <ListRow
              title="App settings"
              subtitle="Categories, defaults and features"
              leading={<RowIcon icon={SlidersHorizontal} />}
              onPress={() => nav.navigate("AdminApp")}
              divider
            />
            <ListRow
              title="Users"
              subtitle="Plans"
              leading={<RowIcon icon={UsersRound} />}
              onPress={() => nav.navigate("AdminUsers")}
              divider
            />
            <ListRow
              title="System"
              subtitle="Server address and connection"
              leading={<RowIcon icon={Server} />}
              onPress={() => nav.navigate("AdminSystem")}
            />
          </Section>
        </>
      ) : null}
    </AdminScreen>
  );
}

function AiCard({
  data,
  last,
  testing,
  onTest,
}: {
  data: HomeData;
  last: LastTest | null;
  testing: boolean;
  onTest: () => void;
}) {
  const { c } = useTheme();
  const active = data.keys.find((k) => k.isActive) ?? null;
  const status = aiStatus(active, last?.result ?? null);
  const dot = status.tone === "positive" ? c.positive : status.tone === "negative" ? c.negative : c.textMuted;
  const line = [styles.line, { borderTopColor: c.line }];

  return (
    <Surface radius="lg" padded={tokens.space[5]}>
      <View style={styles.statusRow}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <Text variant="title" style={styles.shrink}>
          {status.label}
        </Text>
      </View>
      <Text variant="body" tone="muted" style={styles.detail}>
        {status.detail}
      </Text>

      {PURPOSES.map((p) => (
        <View key={p.purpose} accessible style={line}>
          <Text variant="body" tone="muted">
            {p.label}
          </Text>
          <Text variant="body" weight="500" numberOfLines={1} style={styles.value}>
            {modelLabel(data.settings.llm[MODEL_FIELD[p.purpose]])}
          </Text>
        </View>
      ))}
      <View accessible accessibilityLiveRegion="polite" style={line}>
        <Text variant="body" tone="muted">
          {last ? `Last test, ${last.purpose}` : "Last test"}
        </Text>
        <Text
          variant="body"
          weight="500"
          tone={!last ? "muted" : last.result.ok ? "positive" : "negative"}
          style={styles.value}
        >
          {last ? testSummary(last.result) : "Not run yet"}
        </Text>
      </View>
      {last && !last.result.ok ? (
        <Text variant="caption" tone="negative" numberOfLines={3}>
          {testResultLabel(last.result)}
        </Text>
      ) : null}

      <Button
        label="Test connection"
        variant="secondary"
        fullWidth
        loading={testing}
        onPress={onTest}
        style={styles.testBtn}
      />
    </Surface>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  shrink: { flexShrink: 1 },
  detail: { marginTop: tokens.space[1], marginBottom: tokens.space[4] },
  line: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  value: { flex: 1, textAlign: "right" },
  testBtn: { marginTop: tokens.space[2] },
});
