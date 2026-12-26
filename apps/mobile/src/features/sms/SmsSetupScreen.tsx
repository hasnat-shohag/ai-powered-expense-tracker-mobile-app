import { useCallback, useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { useBumpReload } from "../../navigation/reload";
import {
  disableSmsReading,
  enableSmsReading,
  getSmsSettings,
  setAiFallback,
  smsPermissionGranted,
  smsSupported,
} from "../../sms/ingest";
import { Button, Surface, Text } from "../../ui";
import { ScreenHeader } from "../profile/ScreenHeader";

type State = { kind: "loading" } | { kind: "ready"; enabled: boolean; aiFallback: boolean };

/**
 * The prominent disclosure Google Play asks for, shown before Android's SMS
 * permission dialog: what is read, what is kept, what leaves the phone. The
 * permission is requested only after an explicit tap on Allow; going back is
 * not consent.
 */
export function SmsSetupScreen({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const flash = useFlash();
  const bumpReload = useBumpReload();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [aiFallback, setAi] = useState(true);
  const supported = smsSupported();

  useEffect(() => {
    let alive = true;
    getSmsSettings()
      .then((s) => {
        if (!alive) return;
        setAi(s.aiFallback);
        setState({ kind: "ready", enabled: s.enabled && smsPermissionGranted(), aiFallback: s.aiFallback });
      })
      .catch(() => alive && setState({ kind: "ready", enabled: false, aiFallback: true }));
    return () => {
      alive = false;
    };
  }, []);

  const allow = useCallback(async () => {
    setBusy(true);
    try {
      const on = await enableSmsReading(aiFallback);
      if (on) {
        bumpReload();
        flash("Reading bank and wallet messages");
        setState({ kind: "ready", enabled: true, aiFallback });
      } else {
        flash("Permission not given. Nothing was read.");
      }
    } finally {
      setBusy(false);
    }
  }, [aiFallback, bumpReload, flash]);

  const turnOff = useCallback(async () => {
    await disableSmsReading();
    setState({ kind: "ready", enabled: false, aiFallback });
    flash("Stopped reading messages");
  }, [aiFallback, flash]);

  const toggleAi = useCallback(
    (v: boolean) => {
      setAi(v);
      if (state.kind === "ready" && state.enabled) void setAiFallback(v);
    },
    [state],
  );

  const enabled = state.kind === "ready" && state.enabled;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScreenHeader title="Bank and wallet messages" onBack={onClose} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + tokens.space[6] }]}>
        {!supported ? (
          <Surface radius="lg" padded={tokens.space[4]} style={styles.card}>
            <Text variant="heading">Not available in this version</Text>
            <Text variant="body" tone="muted">
              This copy of the app can't read SMS. You can still share a message into the app: long-press it in
              your messages app, tap Share and pick Expense Tracker.
            </Text>
          </Surface>
        ) : (
          <>
            <Surface radius="lg" padded={tokens.space[4]} style={styles.card}>
              <Text variant="heading">Add expenses from your SMS</Text>
              <Text variant="body">
                Expense Tracker can read the SMS your bank and mobile wallets (bKash, Nagad and others) send
                when money leaves your account, and turn each one into an expense for you to check.
              </Text>
              <Point title="What is read">
                Incoming SMS and your SMS inbox from the last 30 days. Each message is checked on your phone.
              </Point>
              <Point title="What is kept">
                Only messages about money, such as payments, purchases and transfers. Every other message, including
                personal chats and one-time codes, is skipped on your phone and never stored or sent anywhere.
              </Point>
              <Point title="What leaves your phone">
                Nothing, until you confirm an expense, unless you turn on the AI option below. A confirmed expense is
                synced to your account like any other, with a copy of the message that has balances and account
                numbers hidden.
              </Point>
              <Point title="You decide">
                Every expense waits for you on a review screen. You can turn this off at any time here.
              </Point>
            </Surface>

            <Surface radius="lg" padded={tokens.space[4]} style={[styles.card, styles.row]}>
              <View style={styles.flex}>
                <Text variant="body" weight="500">
                  Use AI for messages the app can't read
                </Text>
                <Text variant="caption" tone="muted">
                  When a message from bKash, Nagad or a supported bank has a layout the app can't read, sends its
                  text, with balances and account numbers hidden, to the AI model that reads your typed expenses.
                </Text>
              </View>
              <Switch
                value={aiFallback}
                onValueChange={toggleAi}
                trackColor={{ false: c.line, true: c.accent }}
                thumbColor={c.surfaceRaised}
                ios_backgroundColor={c.line}
                accessibilityLabel="Use AI for messages the app can't read"
              />
            </Surface>

            {state.kind === "loading" ? null : enabled ? (
              <View style={styles.actions}>
                <Text variant="label" tone="muted">
                  On. New bank and wallet messages appear on Home for review.
                </Text>
                <Button label="Turn off" variant="secondary" onPress={() => void turnOff()} fullWidth />
                <Button
                  label="Remove the SMS permission"
                  variant="ghost"
                  onPress={() => void Linking.openSettings()}
                  fullWidth
                />
              </View>
            ) : (
              <View style={styles.actions}>
                <Button label="Allow" onPress={() => void allow()} loading={busy} fullWidth />
                <Button label="Not now" variant="ghost" onPress={onClose} fullWidth />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Point({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.point}>
      <Text variant="label">{title}</Text>
      <Text variant="body" tone="muted">
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { paddingHorizontal: tokens.space.inset, gap: tokens.space[4] },
  card: { gap: tokens.space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  point: { gap: tokens.space[1] },
  actions: { gap: tokens.space[2] },
});
