import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  Cpu,
  KeyRound,
  Server,
  SlidersHorizontal,
  UsersRound,
  type LucideIcon,
} from "lucide-react-native";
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
import { aiStatus, capitalize, modelLabel, PURPOSES, MODEL_FIELD, testResultLabel } from "./adminModel";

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
      {state.kind === "loading" ? <LoadingBlocks heights={[112, 148, 96]} /> : null}
      {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      {state.kind === "ready" ? (
        <>
          <StatusCards data={state.data} last={last} testing={testing} onTest={() => void runTest()} />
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
              value={state.data.keys.length ? String(state.data.keys.length) : null}
              leading={<RowIcon icon={KeyRound} />}
              onPress={() => nav.navigate("AdminKeys")}
              chevron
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

function StatusCards({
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

  return (
    <View style={styles.cards}>
      <Surface radius="lg" padded={tokens.space[5]} style={styles.card}>
        <Text variant="label" tone="muted">
          AI
        </Text>
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: dot }]} />
          <Text variant="title">{status.label}</Text>
        </View>
        <Text variant="body" tone="muted">
          {status.detail}
        </Text>
      </Surface>

      <View style={styles.bento}>
        <Surface radius="lg" padded={tokens.space[4]} style={[styles.card, styles.half]}>
          <Text variant="label" tone="muted">
            Models
          </Text>
          {PURPOSES.map((p) => (
            <View key={p.purpose} style={styles.modelLine}>
              <Text variant="caption" tone="muted">
                {p.label}
              </Text>
              <Text variant="body" weight="500" numberOfLines={1}>
                {modelLabel(data.settings.llm[MODEL_FIELD[p.purpose]])}
              </Text>
            </View>
          ))}
        </Surface>

        <Surface radius="lg" padded={tokens.space[4]} style={[styles.card, styles.half]}>
          <Text variant="label" tone="muted">
            Last test
          </Text>
          {last ? (
            <>
              <Text variant="heading" tone={last.result.ok ? "positive" : "negative"}>
                {last.result.ok ? `${last.result.latencyMs} ms` : "Failed"}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={3}>
                {`${capitalize(last.purpose)} · ${testResultLabel(last.result)}`}
              </Text>
            </>
          ) : (
            <Text variant="body" tone="muted">
              Not run yet
            </Text>
          )}
          <Button
            label="Test parse"
            variant="secondary"
            loading={testing}
            onPress={onTest}
            style={styles.testBtn}
          />
        </Surface>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { gap: tokens.space[3] },
  card: { gap: tokens.space[2] },
  statusRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bento: { flexDirection: "row", gap: tokens.space[3] },
  half: { flex: 1 },
  modelLine: { gap: 0 },
  testBtn: { marginTop: "auto" },
});
