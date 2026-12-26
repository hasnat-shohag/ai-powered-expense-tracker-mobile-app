import { useCallback, useState, type ReactNode } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useAuth, useUser } from "@clerk/clerk-expo";
import Constants from "expo-constants";
import CreditCard from "lucide-react-native/icons/credit-card";
import MessageSquareText from "lucide-react-native/icons/message-square-text";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import UserRound from "lucide-react-native/icons/user-round";
import type { LucideIcon } from "lucide-react-native";
import { wipeLocalData } from "../../auth/wipe";
import { getMeta, SYNC_LAST_AT_KEY } from "../../db";
import { useTheme, type ThemeOverride } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { TAB_BAR_HEIGHT } from "../../navigation/FloatingTabBar";
import { useBumpReload } from "../../navigation/reload";
import { syncNow } from "../../sync/engine";
import { Button, ListRow, SegmentedControl, Skeleton, Surface, Text } from "../../ui";
import { Avatar } from "./Avatar";
import { firstText, lastSyncedLabel } from "./profileModel";
import { useMe } from "./useMe";

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
] as const satisfies readonly { value: ThemeOverride; label: string }[];

/** Expenses default to taka; a per-user currency is not stored yet. */
const DEFAULT_CURRENCY = "BDT";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        {title}
      </Text>
      <Surface radius="lg" padded={0} style={styles.group}>
        {children}
      </Surface>
    </View>
  );
}

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { c } = useTheme();
  return <Icon size={20} color={c.textMuted} strokeWidth={1.75} />;
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * Profile tab: who is signed in, theme and defaults, account screens, the
 * admin area (admins only), app version and manual sync, and sign-out.
 * Sign-out wipes the local mirror, the only on-device tenant boundary; the
 * server is the source of truth, so the next sign-in pulls everything back.
 */
export function ProfileScreen() {
  const { c, override, setOverride } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const flash = useFlash();
  const bumpReload = useBumpReload();
  const { user } = useUser();
  const { signOut } = useAuth();
  const { me, isAdmin, loading, reload } = useMe();

  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const readLastSync = useCallback(() => {
    getMeta(SYNC_LAST_AT_KEY)
      .then(setLastSyncAt)
      .catch(() => {});
  }, []);

  // Refresh on every focus (e.g. back from Account after a rename).
  useFocusEffect(
    useCallback(() => {
      void reload();
      readLastSync();
    }, [reload, readLastSync]),
  );

  const email = firstText(user?.primaryEmailAddress?.emailAddress, me?.user.email);
  const name = firstText(me?.user.displayName, user?.fullName, user?.firstName);
  const title = name ?? email ?? "Signed in";
  const subtitle = name ? email : null;
  const timezone = firstText(me?.user.timezone);
  const plan = firstText(me?.subscription.plan);
  const version = firstText(Constants.expoConfig?.version);
  const synced = lastSyncedLabel(lastSyncAt);

  const onSync = useCallback(async () => {
    setSyncing(true);
    try {
      const r = await syncNow();
      if (r.skipped === "offline") flash("You are offline. Sync will retry later.");
      else if (r.skipped === "unconfigured") flash("Sync is not set up.");
      else if (r.skipped === "busy") flash("A sync is already running.");
      else {
        flash("Synced");
        if (r.pulled > 0) bumpReload();
      }
    } catch {
      flash("Sync failed. Try again later.");
    } finally {
      setSyncing(false);
      readLastSync();
    }
  }, [flash, bumpReload, readLastSync]);

  // Same order as before the redesign: end the Clerk session, then wipe.
  const doSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOut();
      await wipeLocalData();
    } finally {
      setSigningOut(false);
    }
  }, [signOut]);

  const confirmSignOut = useCallback(() => {
    Alert.alert(
      "Sign out?",
      "Your expenses are removed from this device. Synced expenses come back when you sign in again.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => void doSignOut() },
      ],
    );
  }, [doSignOut]);

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + tokens.space[4],
          paddingBottom: TAB_BAR_HEIGHT + insets.bottom + tokens.space[6],
        },
      ]}
    >
      <Text variant="title" accessibilityRole="header">
        Profile
      </Text>

      <View style={styles.identity}>
        <Avatar uri={user?.imageUrl} name={name} email={email} size={64} />
        <View style={styles.identityText}>
          <Text variant="heading" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="body" tone="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <Section title="Preferences">
        <View style={[styles.themeBlock, { borderBottomColor: c.line }]}>
          <Text variant="body" weight="500">
            Theme
          </Text>
          <SegmentedControl
            options={THEME_OPTIONS}
            value={override}
            onChange={setOverride}
            accessibilityLabel="Theme"
          />
        </View>
        <ListRow title="Default currency" value={DEFAULT_CURRENCY} divider={!!timezone || loading} />
        {timezone ? (
          <ListRow title="Timezone" value={timezone} />
        ) : loading ? (
          <ListRow title="Timezone" trailing={<Skeleton width={96} height={14} />} />
        ) : null}
      </Section>

      <Section title="Account">
        <ListRow
          title="Profile"
          subtitle="Name and timezone"
          leading={<RowIcon icon={UserRound} />}
          onPress={() => nav.navigate("Account")}
          divider
        />
        <ListRow
          title="Subscription"
          value={plan ? capitalize(plan) : null}
          leading={<RowIcon icon={CreditCard} />}
          onPress={() => nav.navigate("Subscription")}
          chevron
        />
      </Section>

      <Section title="Capture">
        <ListRow
          title="Bank and wallet messages"
          subtitle="Add expenses from bKash, Nagad and bank SMS"
          leading={<RowIcon icon={MessageSquareText} />}
          onPress={() => nav.navigate("SmsSetup")}
        />
      </Section>

      {isAdmin ? (
        <Section title="Admin">
          <ListRow
            title="Admin console"
            subtitle="Models, API keys, app settings and users"
            leading={<RowIcon icon={ShieldCheck} />}
            onPress={() => nav.navigate("Admin")}
          />
        </Section>
      ) : null}

      <Section title="About">
        {version ? <ListRow title="Version" value={version} divider /> : null}
        {/* Not a ListRow: its accessible grouping would swallow the button. */}
        <View style={styles.syncRow}>
          <View style={styles.syncText}>
            <Text variant="body" weight="500">
              Sync
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {synced ?? "Not synced on this device yet"}
            </Text>
          </View>
          <Button
            label="Sync now"
            variant="secondary"
            loading={syncing}
            onPress={() => void onSync()}
          />
        </View>
      </Section>

      <Button
        label="Sign out"
        variant="dangerGhost"
        fullWidth
        loading={signingOut}
        onPress={confirmSignOut}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: tokens.space.inset, gap: tokens.space[6] },
  identity: { flexDirection: "row", alignItems: "center", gap: tokens.space[4] },
  identityText: { flex: 1, gap: 2 },
  section: { gap: tokens.space[2] },
  group: { paddingHorizontal: tokens.space[4] },
  syncRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingVertical: tokens.space[2],
  },
  syncText: { flex: 1, gap: 2 },
  themeBlock: {
    gap: tokens.space[3],
    paddingVertical: tokens.space[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
