import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import UsersRound from "lucide-react-native/icons/users-round";
import type { AdminUser, Plan } from "@expense/shared";
import { adminError, changePlan, listUsers } from "../../api/admin";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { Button, EmptyState, ListRow, SegmentedControl, Sheet, Text, TextField } from "../../ui";
import { firstText } from "../profile/profileModel";
import {
  AdminScreen,
  Badge,
  ErrorBlock,
  InlineError,
  LoadingBlocks,
  Section,
  useAdminResource,
} from "./AdminLayout";
import { capitalize, seenLabel } from "./adminModel";

const PLAN_OPTIONS = [
  { value: "free", label: "Free" },
  { value: "pro", label: "Pro" },
] as const satisfies readonly { value: Plan; label: string }[];

function userName(u: AdminUser): string {
  return firstText(u.displayName, u.email) ?? u.id;
}

/** Users with their plan and last activity; tap one to change the plan. */
export function UsersScreen() {
  const flash = useFlash();
  const { state, reload, setData } = useAdminResource(listUsers);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AdminUser | null>(null);

  const users = state.kind === "ready" ? state.data : [];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => `${u.displayName} ${u.email}`.toLowerCase().includes(q));
  }, [users, query]);

  const onChanged = (userId: string, plan: Plan) => {
    setData(users.map((u) => (u.id === userId ? { ...u, plan } : u)));
    setSelected(null);
    flash(`Plan changed to ${capitalize(plan)}`);
  };

  return (
    <AdminScreen title="Users">
      {state.kind === "loading" ? <LoadingBlocks heights={[48, 240]} /> : null}
      {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      {state.kind === "ready" && users.length === 0 ? (
        <EmptyState icon={UsersRound} title="No users yet" body="People appear here after they first sign in." />
      ) : null}
      {users.length > 0 ? (
        <>
          <TextField label="Search" value={query} onChangeText={setQuery} placeholder="Name or email" />
          {shown.length === 0 ? (
            <Text variant="body" tone="muted">
              No user matches.
            </Text>
          ) : (
            <Section title={`${shown.length} ${shown.length === 1 ? "user" : "users"}`}>
              {shown.map((u, i) => {
                const name = firstText(u.displayName);
                const subtitle = [name ? u.email : null, seenLabel(u.lastSeenAt)].filter(Boolean).join(" · ");
                return (
                  <ListRow
                    key={u.id}
                    title={userName(u)}
                    subtitle={subtitle}
                    trailing={
                      <View style={styles.badges}>
                        {u.isAdmin ? <Badge label="Admin" /> : null}
                        <Badge label={capitalize(u.plan)} accent={u.plan === "pro"} />
                      </View>
                    }
                    chevron
                    onPress={() => setSelected(u)}
                    divider={i < shown.length - 1}
                  />
                );
              })}
            </Section>
          )}
        </>
      ) : null}

      <PlanSheet user={selected} onClose={() => setSelected(null)} onChanged={onChanged} />
    </AdminScreen>
  );
}

function PlanSheet({
  user,
  onClose,
  onChanged,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onChanged: (userId: string, plan: Plan) => void;
}) {
  const [plan, setPlan] = useState<Plan>("free");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setPlan(user.plan);
      setError(null);
    }
  }, [user]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const r = await changePlan(user.id, plan);
      onChanged(user.id, r.subscription.plan);
    } catch (err) {
      setError(adminError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={user !== null}
      onClose={onClose}
      title={user ? userName(user) : ""}
      footer={
        <Button
          label="Save plan"
          fullWidth
          disabled={!user || plan === user.plan}
          loading={saving}
          onPress={() => void save()}
        />
      }
    >
      {user ? (
        <View style={styles.sheet}>
          {firstText(user.displayName) ? (
            <Text variant="body" tone="muted">
              {user.email}
            </Text>
          ) : null}
          <SegmentedControl options={PLAN_OPTIONS} value={plan} onChange={setPlan} accessibilityLabel="Plan" />
          <Text variant="caption" tone="muted">
            Applies the next time their app loads the account. No payment is involved.
          </Text>
          {error ? <InlineError message={error} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", gap: tokens.space[1] },
  sheet: { gap: tokens.space[4] },
});
