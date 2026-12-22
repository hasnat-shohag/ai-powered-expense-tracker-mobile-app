import { useCallback, useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUser } from "@clerk/clerk-expo";
import { getMe, patchMe } from "../../api/client";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, Skeleton, Text, TextField } from "../../ui";
import { Avatar } from "./Avatar";
import { firstText } from "./profileModel";
import { ScreenHeader } from "./ScreenHeader";
import { accountErrorMessage } from "./useMe";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

/**
 * Account / profile. Email and avatar come from Clerk; the editable fields
 * (display name, timezone) are our own, fetched from `GET /me` and saved via
 * `PATCH /me`. Needs network: the profile lives server-side, not in the local
 * mirror.
 */
export function AccountScreen({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useUser();

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [displayName, setDisplayName] = useState("");
  const [timezone, setTimezone] = useState("");
  const [saving, setSaving] = useState(false);

  const email = firstText(user?.primaryEmailAddress?.emailAddress);

  const fetchMe = useCallback(async () => {
    setLoad({ kind: "loading" });
    try {
      const me = await getMe();
      setDisplayName(me.user.displayName);
      setTimezone(me.user.timezone);
      setLoad({ kind: "ready" });
    } catch (err) {
      setLoad({ kind: "error", message: accountErrorMessage(err) });
    }
  }, []);

  useEffect(() => {
    void fetchMe();
  }, [fetchMe]);

  const onSave = useCallback(async () => {
    setSaving(true);
    try {
      const me = await patchMe({
        displayName: displayName.trim() || undefined,
        timezone: timezone.trim() || undefined,
      });
      setDisplayName(me.user.displayName);
      setTimezone(me.user.timezone);
      onClose();
    } catch (err) {
      Alert.alert("Could not save", accountErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }, [displayName, timezone, onClose]);

  const ready = load.kind === "ready";
  const valid = displayName.trim().length > 0 && timezone.trim().length > 0;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScreenHeader title="Account" onBack={onClose} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + tokens.space[6] }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.identity}>
            <Avatar uri={user?.imageUrl} name={displayName} email={email} size={56} />
            {email ? (
              <Text variant="body" tone="muted" numberOfLines={1} style={styles.flex}>
                {email}
              </Text>
            ) : null}
          </View>

          {load.kind === "loading" ? (
            <View style={styles.form}>
              <Skeleton height={68} radius="sm" />
              <Skeleton height={68} radius="sm" />
            </View>
          ) : null}

          {load.kind === "error" ? (
            <View style={styles.form}>
              <Text variant="body" tone="negative">
                {load.message}
              </Text>
              <Button label="Try again" variant="secondary" onPress={() => void fetchMe()} />
            </View>
          ) : null}

          {ready ? (
            <View style={styles.form}>
              <TextField
                label="Display name"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                autoCapitalize="words"
                maxLength={120}
              />
              <TextField
                label="Timezone"
                value={timezone}
                onChangeText={setTimezone}
                placeholder="Asia/Dhaka"
                maxLength={64}
                hint="Used to group your spending by day."
              />
            </View>
          ) : null}
        </ScrollView>

        {ready ? (
          <View
            style={[
              styles.footer,
              { paddingBottom: insets.bottom + tokens.space[3], borderTopColor: c.line, backgroundColor: c.bg },
            ]}
          >
            <Button
              label="Save changes"
              onPress={() => void onSave()}
              disabled={!valid}
              loading={saving}
              fullWidth
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2], gap: tokens.space[6] },
  identity: { flexDirection: "row", alignItems: "center", gap: tokens.space[4] },
  form: { gap: tokens.space[4] },
  footer: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
