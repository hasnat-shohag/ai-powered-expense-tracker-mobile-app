import { useCallback, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import KeyRound from "lucide-react-native/icons/key-round";
import Plus from "lucide-react-native/icons/plus";
import type { ProviderKeyPublic } from "@expense/shared";
import { adminError, createKey, deleteKey, listKeys, setKeyActive } from "../../api/admin";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { Button, Chip, EmptyState, ListRow, Sheet, SheetField, Text } from "../../ui";
import {
  AdminScreen,
  Badge,
  clearLastTest,
  ErrorBlock,
  InlineError,
  LoadingBlocks,
  Section,
  useAdminResource,
} from "./AdminLayout";
import {
  BASE_URL_PRESETS,
  hasErrors,
  maskedKey,
  presetFor,
  urlHost,
  validateKeyForm,
  type KeyFormErrors,
  type PresetId,
} from "./adminModel";

function keyName(k: ProviderKeyPublic): string {
  return k.label.trim() || urlHost(k.baseUrl);
}

/**
 * Provider keys: list (label, host, last four, Active), add, activate or
 * deactivate, delete. The app sees a key only while it is typed into the add
 * form; it is cleared from state the moment it is sent.
 */
export function KeysScreen() {
  const flash = useFlash();
  const { state, reload, refresh } = useAdminResource(listKeys);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<ProviderKeyPublic | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = useCallback(
    async (fn: () => Promise<unknown>, done: string) => {
      setBusy(true);
      setActionError(null);
      try {
        await fn();
        clearLastTest();
        flash(done);
        setSelected(null);
        await refresh();
      } catch (err) {
        setActionError(adminError(err).message);
      } finally {
        setBusy(false);
      }
    },
    [flash, refresh],
  );

  const confirmActivate = useCallback(
    (k: ProviderKeyPublic) => {
      Alert.alert(
        "Activate this key?",
        `Parsing and Ask switch to ${keyName(k)}. The current active key is turned off.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Activate", onPress: () => void run(() => setKeyActive(k.id, true), "Key activated") },
        ],
      );
    },
    [run],
  );

  const confirmDeactivate = useCallback(
    (k: ProviderKeyPublic) => {
      Alert.alert(
        "Deactivate this key?",
        "With no active key, AI uses the server's env config, or stops if there is none.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Deactivate",
            style: "destructive",
            onPress: () => void run(() => setKeyActive(k.id, false), "Key deactivated"),
          },
        ],
      );
    },
    [run],
  );

  const confirmDelete = useCallback(
    (k: ProviderKeyPublic) => {
      Alert.alert(
        "Delete this key?",
        k.isActive
          ? `${keyName(k)} is active. After deleting it, AI uses the server's env config, or stops if there is none. This cannot be undone.`
          : `${keyName(k)} is removed from the server. This cannot be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: () => void run(() => deleteKey(k.id), "Key deleted") },
        ],
      );
    },
    [run],
  );

  const onAdded = useCallback(
    (k: ProviderKeyPublic) => {
      setAdding(false);
      void refresh();
      Alert.alert("Key added", `Activate ${keyName(k)} now? Parsing and Ask switch to it.`, [
        { text: "Later", style: "cancel" },
        { text: "Activate now", onPress: () => void run(() => setKeyActive(k.id, true), "Key activated") },
      ]);
    },
    [refresh, run],
  );

  const keys = state.kind === "ready" ? state.data : [];

  return (
    <AdminScreen
      title="API keys"
      footer={
        state.kind === "ready" && keys.length > 0 ? (
          <Button label="Add key" icon={Plus} fullWidth onPress={() => setAdding(true)} />
        ) : undefined
      }
    >
      {state.kind === "loading" ? <LoadingBlocks heights={[64, 64]} /> : null}
      {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      {state.kind === "ready" && keys.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="No API keys yet"
          body="Add a provider key so parsing and Ask can run."
          action={{ label: "Add key", onPress: () => setAdding(true), variant: "primary" }}
        />
      ) : null}
      {actionError && !selected ? <InlineError message={actionError} /> : null}
      {keys.length > 0 ? (
        <Section title="Keys" caption="Keys are encrypted on the server. This app only ever sees the last four characters.">
          {keys.map((k, i) => (
            <ListRow
              key={k.id}
              title={keyName(k)}
              subtitle={`${urlHost(k.baseUrl)} · ${maskedKey(k.last4)}`}
              trailing={k.isActive ? <Badge label="Active" accent /> : null}
              chevron
              onPress={() => {
                setActionError(null);
                setSelected(k);
              }}
              divider={i < keys.length - 1}
            />
          ))}
        </Section>
      ) : null}

      <Sheet open={selected !== null} onClose={() => setSelected(null)} title={selected ? keyName(selected) : ""}>
        {selected ? (
          <View style={styles.actions}>
            <Text variant="body" tone="muted">
              {`${urlHost(selected.baseUrl)} · ${maskedKey(selected.last4)}`}
            </Text>
            {actionError ? <InlineError message={actionError} /> : null}
            {selected.isActive ? (
              <Button
                label="Deactivate"
                variant="secondary"
                fullWidth
                disabled={busy}
                onPress={() => confirmDeactivate(selected)}
              />
            ) : (
              <Button label="Activate" fullWidth loading={busy} onPress={() => confirmActivate(selected)} />
            )}
            <Button
              label="Delete key"
              variant="dangerGhost"
              fullWidth
              disabled={busy}
              onPress={() => confirmDelete(selected)}
            />
          </View>
        ) : null}
      </Sheet>

      <AddKeySheet open={adding} onClose={() => setAdding(false)} onAdded={onAdded} />
    </AdminScreen>
  );
}

const PRESET_CHIPS: { id: PresetId; label: string }[] = [
  ...BASE_URL_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  { id: "custom", label: "Custom" },
];

function AddKeySheet({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (k: ProviderKeyPublic) => void;
}) {
  const [label, setLabel] = useState("");
  const [baseUrl, setBaseUrl] = useState<string>(BASE_URL_PRESETS[0].url);
  // The only place the app ever holds a provider key. Cleared on submit,
  // success or failure, and whenever the sheet closes. Never logged.
  const [apiKey, setApiKey] = useState("");
  const [errors, setErrors] = useState<KeyFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const preset = presetFor(baseUrl);

  const reset = useCallback(() => {
    setLabel("");
    setBaseUrl(BASE_URL_PRESETS[0].url);
    setApiKey("");
    setErrors({});
    setSubmitError(null);
  }, []);

  const close = useCallback(() => {
    setApiKey("");
    onClose();
  }, [onClose]);

  const pickPreset = (id: PresetId) => {
    const p = BASE_URL_PRESETS.find((x) => x.id === id);
    setBaseUrl(p ? p.url : "");
    setErrors((e) => ({ ...e, baseUrl: undefined }));
  };

  const submit = async () => {
    if (saving) return;
    const form = { label, baseUrl, apiKey };
    const e = validateKeyForm(form);
    setErrors(e);
    setSubmitError(null);
    if (hasErrors(e)) return;
    // Clear the key from state before the request goes out.
    setApiKey("");
    setSaving(true);
    try {
      const created = await createKey({ label: label.trim(), baseUrl: baseUrl.trim(), apiKey: form.apiKey.trim() });
      reset();
      onAdded(created);
    } catch (err) {
      setSubmitError(`${adminError(err).message} Paste the key again to retry.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Add API key"
      footer={<Button label="Save key" fullWidth loading={saving} onPress={() => void submit()} />}
    >
      <View style={styles.form}>
        <View style={styles.presetBlock}>
          <Text variant="label" tone="muted">
            Provider
          </Text>
          <View style={styles.chips}>
            {PRESET_CHIPS.map((p) => (
              <Chip key={p.id} label={p.label} selected={preset === p.id} onPress={() => pickPreset(p.id)} />
            ))}
          </View>
        </View>
        <SheetField
          label="Base URL"
          value={baseUrl}
          onChangeText={(t) => {
            setBaseUrl(t);
            setErrors((x) => ({ ...x, baseUrl: undefined }));
          }}
          placeholder="https://api.example.com/v1"
          keyboardType="url"
          error={errors.baseUrl}
        />
        <SheetField
          label="Label"
          value={label}
          onChangeText={setLabel}
          placeholder="Optional, like Work OpenAI"
          autoCapitalize="words"
          maxLength={80}
          error={errors.label}
        />
        <SheetField
          label="API key"
          value={apiKey}
          onChangeText={(t) => {
            setApiKey(t);
            setErrors((x) => ({ ...x, apiKey: undefined }));
          }}
          placeholder="Paste the key"
          secureTextEntry
          error={errors.apiKey}
          hint="Encrypted on the server. It is not kept on this phone."
        />
        {submitError ? (
          <Text variant="body" tone="negative" accessibilityLiveRegion="polite">
            {submitError}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: tokens.space[3] },
  form: { gap: tokens.space[4] },
  presetBlock: { gap: tokens.space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2], paddingVertical: 4 },
});
