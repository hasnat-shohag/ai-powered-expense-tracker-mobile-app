import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import Activity from "lucide-react-native/icons/activity";
import { ApiError, AuthError, checkHealth } from "../../api/client";
import { API_BASE_URL, isApiConfigured } from "../../config";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, ListRow, Surface, Text } from "../../ui";
import { firstText } from "../profile/profileModel";
import { AdminScreen, Section } from "./AdminLayout";

type Health =
  | { kind: "idle" }
  | { kind: "ok"; ms: number; db: string }
  | { kind: "error"; message: string };

function healthError(err: unknown): string {
  if (err instanceof AuthError) return "The server rejected this session. Sign out and back in.";
  if (err instanceof ApiError) {
    if (err.status === 0) return isApiConfigured()
      ? "Could not reach the server. Check the address and your connection."
      : "No server address is set in this build.";
    if (err.status === 503) return "The server is up but the database is not responding.";
    return `The server answered with an error (${err.status}).`;
  }
  return "The test failed.";
}

/** Server address, app version and a connection test (server + database). */
export function SystemScreen() {
  const { c } = useTheme();
  const [health, setHealth] = useState<Health>({ kind: "idle" });
  const [testing, setTesting] = useState(false);
  const version = firstText(Constants.expoConfig?.version);

  const test = async () => {
    setTesting(true);
    const started = Date.now();
    try {
      const r = await checkHealth();
      setHealth({ kind: "ok", ms: Date.now() - started, db: r.db });
    } catch (err) {
      setHealth({ kind: "error", message: healthError(err) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <AdminScreen title="System">
      <Section title="App">
        <ListRow
          title="Server"
          subtitle={isApiConfigured() ? API_BASE_URL : "Not set in this build"}
          divider={!!version}
        />
        {version ? <ListRow title="Version" value={version} /> : null}
      </Section>

      <View style={styles.block}>
        <Button
          label="Test connection"
          icon={Activity}
          variant="secondary"
          loading={testing}
          onPress={() => void test()}
        />
        {health.kind !== "idle" ? (
          <Surface radius="lg" padded={tokens.space[4]} style={styles.result} accessibilityLiveRegion="polite">
            {health.kind === "ok" ? (
              <>
                <View style={styles.statusRow}>
                  <View style={[styles.dot, { backgroundColor: c.positive }]} />
                  <Text variant="heading">Connected</Text>
                  <Text variant="body" tone="muted" tabular style={styles.ms}>
                    {`${health.ms} ms`}
                  </Text>
                </View>
                <Text variant="body" tone="muted">
                  {health.db === "up" ? "Database is responding." : `Database: ${health.db}`}
                </Text>
              </>
            ) : (
              <>
                <View style={styles.statusRow}>
                  <View style={[styles.dot, { backgroundColor: c.negative }]} />
                  <Text variant="heading">Not connected</Text>
                </View>
                <Text variant="body" tone="muted">
                  {health.message}
                </Text>
              </>
            )}
          </Surface>
        ) : null}
      </View>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  block: { gap: tokens.space[3] },
  result: { gap: tokens.space[2] },
  statusRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  ms: { marginLeft: "auto" },
});
