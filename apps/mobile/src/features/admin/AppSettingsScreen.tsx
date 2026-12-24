import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import X from "lucide-react-native/icons/x";
import type { AppSettings } from "@expense/shared";
import { adminError, getAdminSettings, putAdminSettings } from "../../api/admin";
import { ApiError } from "../../api/client";
import { rememberAppConfigFromSettings } from "../../api/appConfig";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { Button, IconButton, Text, TextField } from "../../ui";
import {
  AdminScreen,
  ErrorBlock,
  InlineError,
  LoadingBlocks,
  Section,
  useAdminResource,
} from "./AdminLayout";
import {
  addCategory,
  formFromSettings,
  MAX_CATEGORIES,
  moveItem,
  PROMPT_NOTES_MAX,
  removeAt,
  sameForm,
  settingsPayload,
  settingsServerErrors,
  type SettingsForm,
  type SettingsFormErrors,
} from "./adminModel";

/** Canonical categories, defaults, feature switches and parser notes. */
export function AppSettingsScreen() {
  const { state, reload, setData } = useAdminResource(getAdminSettings);
  if (state.kind !== "ready") {
    return (
      <AdminScreen title="App settings">
        {state.kind === "loading" ? <LoadingBlocks heights={[200, 140, 160]} /> : null}
        {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      </AdminScreen>
    );
  }
  return <SettingsEditor settings={state.data} onSaved={setData} />;
}

const FEATURES: { key: keyof AppSettings["features"]; title: string; subtitle: string }[] = [
  { key: "voice", title: "Voice capture", subtitle: "Mic button in Add expense" },
  { key: "receipts", title: "Receipt photos", subtitle: "Camera and gallery in Add expense" },
  { key: "ask", title: "Ask", subtitle: "Questions about your spending" },
];

function SettingsEditor({ settings, onSaved }: { settings: AppSettings; onSaved: (s: AppSettings) => void }) {
  const { c } = useTheme();
  const flash = useFlash();
  const saved = useMemo(() => formFromSettings(settings), [settings]);
  const [form, setForm] = useState<SettingsForm>(saved);
  const [newCategory, setNewCategory] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [errors, setErrors] = useState<SettingsFormErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = !sameForm(form, saved);
  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const onAdd = () => {
    const r = addCategory(form.categories, newCategory);
    if (!r.ok) {
      setAddError(r.error);
      return;
    }
    set("categories", r.list);
    setNewCategory("");
    setAddError(null);
  };

  const save = useCallback(async () => {
    const r = settingsPayload(form);
    setSaveError(null);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const next = await putAdminSettings(r.payload);
      rememberAppConfigFromSettings(next);
      setForm(formFromSettings(next));
      onSaved(next);
      flash("Settings saved");
    } catch (err) {
      const inline =
        err instanceof ApiError ? settingsServerErrors(err.status, err.body) : {};
      if (Object.keys(inline).length > 0) setErrors(inline);
      else setSaveError(adminError(err).message);
    } finally {
      setSaving(false);
    }
  }, [form, onSaved, flash]);

  const n = form.categories.length;

  return (
    <AdminScreen
      title="App settings"
      footer={
        <View style={styles.footer}>
          {saveError ? <InlineError message={saveError} /> : null}
          <Button label="Save settings" fullWidth disabled={!dirty} loading={saving} onPress={() => void save()} />
        </View>
      }
    >
      <Section
        title="Categories"
        caption={`Listed first when picking a category and given to the parser. ${n} of ${MAX_CATEGORIES}.`}
      >
        {n === 0 ? (
          <View style={styles.emptyCats}>
            <Text variant="body" tone="muted">
              No categories yet. The parser picks its own.
            </Text>
          </View>
        ) : (
          form.categories.map((cat, i) => (
            <View
              key={cat}
              style={[styles.catRow, i < n - 1 && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]}
            >
              <Text variant="body" weight="500" numberOfLines={1} style={styles.flex}>
                {cat}
              </Text>
              <IconButton
                icon={ArrowUp}
                label={`Move ${cat} up`}
                disabled={i === 0}
                onPress={() => set("categories", moveItem(form.categories, i, -1))}
              />
              <IconButton
                icon={ArrowDown}
                label={`Move ${cat} down`}
                disabled={i === n - 1}
                onPress={() => set("categories", moveItem(form.categories, i, 1))}
              />
              <IconButton
                icon={X}
                label={`Remove ${cat}`}
                onPress={() => set("categories", removeAt(form.categories, i))}
              />
            </View>
          ))
        )}
      </Section>
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <TextField
            label="New category"
            value={newCategory}
            onChangeText={(t) => {
              setNewCategory(t);
              setAddError(null);
            }}
            placeholder="Groceries"
            autoCapitalize="words"
            maxLength={40}
            error={addError}
          />
        </View>
        <Button label="Add" variant="secondary" onPress={onAdd} disabled={n >= MAX_CATEGORIES} style={styles.addBtn} />
      </View>

      <Section title="Defaults" padded>
        <TextField
          label="Currency"
          value={form.currency}
          onChangeText={(t) => set("currency", t.toUpperCase())}
          placeholder="BDT"
          autoCapitalize="characters"
          maxLength={3}
          error={errors.currency}
          hint="Used when a capture names no currency."
        />
        <TextField
          label="Timezone"
          value={form.timezone}
          onChangeText={(t) => set("timezone", t)}
          placeholder="Asia/Dhaka"
          maxLength={64}
          error={errors.timezone}
        />
      </Section>

      <Section title="Features">
        {/* Not ListRow: its accessible grouping would swallow the switch. */}
        {FEATURES.map((f, i) => (
          <View
            key={f.key}
            style={[
              styles.switchRow,
              i < FEATURES.length - 1 && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth },
            ]}
          >
            <View style={styles.flex}>
              <Text variant="body" weight="500">
                {f.title}
              </Text>
              <Text variant="caption" tone="muted">
                {f.subtitle}
              </Text>
            </View>
            <Switch
              value={form.features[f.key]}
              onValueChange={(v) => set("features", { ...form.features, [f.key]: v })}
              trackColor={{ false: c.line, true: c.accent }}
              thumbColor={c.surfaceRaised}
              ios_backgroundColor={c.line}
              accessibilityLabel={f.title}
              accessibilityHint={f.subtitle}
            />
          </View>
        ))}
      </Section>

      <Section title="Parser notes" padded>
        <TextField
          label="Extra instructions"
          value={form.promptNotes}
          onChangeText={(t) => set("promptNotes", t)}
          placeholder="For example: rickshaw and CNG count as Transport."
          autoCapitalize="sentences"
          multiline
          maxLength={PROMPT_NOTES_MAX}
          error={errors.promptNotes}
          hint={`${form.promptNotes.length} / ${PROMPT_NOTES_MAX}`}
        />
      </Section>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: tokens.space[3] },
  emptyCats: { paddingVertical: tokens.space[4] },
  switchRow: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: tokens.space[3], paddingVertical: tokens.space[2] },
  catRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: tokens.space[1] },
  addRow: { flexDirection: "row", alignItems: "flex-start", gap: tokens.space[3], marginTop: -tokens.space[2] },
  addBtn: { marginTop: 20 },
});
