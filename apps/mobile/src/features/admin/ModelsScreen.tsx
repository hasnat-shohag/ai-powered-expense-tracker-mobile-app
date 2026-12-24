import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import type { AppSettings, LlmPurpose } from "@expense/shared";
import { adminError, getAdminSettings, listModels, putAdminSettings, testModel } from "../../api/admin";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { Button, ListRow, Sheet, SheetField, Skeleton, Surface, Text } from "../../ui";
import {
  AdminScreen,
  ErrorBlock,
  InlineError,
  LoadingBlocks,
  setLastTest,
  clearLastTest,
  useAdminResource,
} from "./AdminLayout";
import {
  filterModels,
  modelLabel,
  modelsFromSettings,
  modelsPayload,
  PURPOSES,
  testResultLabel,
  type ModelChoice,
  type TestResult,
} from "./adminModel";

type ModelList = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; models: string[] };

/**
 * One model per purpose (parse, receipt, chat), picked from the active
 * provider's model list or typed by hand. Empty = the server default. Tests
 * run against the saved settings, so they are off while there are unsaved
 * changes.
 */
export function ModelsScreen() {
  const { state, reload, setData } = useAdminResource(getAdminSettings);
  const [list, setList] = useState<ModelList>({ kind: "loading" });

  const loadModels = useCallback(async () => {
    setList({ kind: "loading" });
    try {
      setList({ kind: "ready", models: await listModels() });
    } catch (err) {
      setList({ kind: "error", message: adminError(err).message });
    }
  }, []);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  if (state.kind !== "ready") {
    return (
      <AdminScreen title="Models">
        {state.kind === "loading" ? <LoadingBlocks heights={[132, 132, 132]} /> : null}
        {state.kind === "error" ? <ErrorBlock error={state.error} onRetry={() => void reload()} /> : null}
      </AdminScreen>
    );
  }
  return <ModelsForm settings={state.data} onSaved={setData} list={list} onRetryList={() => void loadModels()} />;
}

function ModelsForm({
  settings,
  onSaved,
  list,
  onRetryList,
}: {
  settings: AppSettings;
  onSaved: (s: AppSettings) => void;
  list: ModelList;
  onRetryList: () => void;
}) {
  const flash = useFlash();
  const saved = useMemo(() => modelsFromSettings(settings.llm), [settings]);
  const [choice, setChoice] = useState<ModelChoice>(saved);
  const [picking, setPicking] = useState<LlmPurpose | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tests, setTests] = useState<Partial<Record<LlmPurpose, TestResult>>>({});
  const [testing, setTesting] = useState<LlmPurpose | null>(null);

  const dirty = PURPOSES.some((p) => choice[p.purpose].trim() !== saved[p.purpose].trim());

  const save = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      // Read fresh first so a key activated elsewhere is not rolled back.
      const fresh = await getAdminSettings();
      const next = await putAdminSettings(modelsPayload(fresh.llm, choice));
      setChoice(modelsFromSettings(next.llm));
      setTests({});
      clearLastTest();
      onSaved(next);
      flash("Models saved");
    } catch (err) {
      setSaveError(adminError(err).message);
    } finally {
      setSaving(false);
    }
  }, [choice, onSaved, flash]);

  const runTest = useCallback(async (purpose: LlmPurpose) => {
    setTesting(purpose);
    let r: TestResult;
    try {
      r = await testModel(purpose);
    } catch (err) {
      r = { ok: false, latencyMs: 0, model: "", error: adminError(err).message };
    }
    setLastTest(purpose, r);
    setTests((t) => ({ ...t, [purpose]: r }));
    setTesting(null);
  }, []);

  const pickingMeta = PURPOSES.find((p) => p.purpose === picking);

  return (
    <AdminScreen
      title="Models"
      footer={
        <View style={styles.footer}>
          {saveError ? <InlineError message={saveError} /> : null}
          <Button label="Save models" fullWidth disabled={!dirty} loading={saving} onPress={() => void save()} />
        </View>
      }
    >
      {PURPOSES.map((p) => {
        const result = tests[p.purpose];
        return (
          <Surface key={p.purpose} radius="lg" padded={tokens.space[4]} style={styles.card}>
            <View style={styles.cardHead}>
              <Text variant="heading" accessibilityRole="header">
                {p.label}
              </Text>
              <Text variant="caption" tone="muted">
                {p.hint}
              </Text>
            </View>
            <ModelButton
              label={`${p.label} model`}
              value={choice[p.purpose]}
              onPress={() => setPicking(p.purpose)}
            />
            <View style={styles.testRow}>
              <Button
                label="Test"
                variant="secondary"
                disabled={dirty || (testing !== null && testing !== p.purpose)}
                loading={testing === p.purpose}
                onPress={() => void runTest(p.purpose)}
              />
              <Text
                variant="caption"
                tone={result ? (result.ok ? "positive" : "negative") : "muted"}
                style={styles.flex}
                numberOfLines={3}
                accessibilityLiveRegion="polite"
              >
                {dirty ? "Save to test this choice." : result ? testResultLabel(result) : ""}
              </Text>
            </View>
          </Surface>
        );
      })}

      <ModelPicker
        open={picking !== null}
        title={pickingMeta ? `${pickingMeta.label} model` : "Model"}
        value={picking ? choice[picking] : ""}
        list={list}
        onRetryList={onRetryList}
        onClose={() => setPicking(null)}
        onPick={(m) => {
          if (picking) setChoice((cur) => ({ ...cur, [picking]: m }));
          setPicking(null);
        }}
      />
    </AdminScreen>
  );
}

function ModelButton({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${modelLabel(value)}`}
      accessibilityHint="Opens the model list"
      style={({ pressed }) => [
        styles.modelBtn,
        { backgroundColor: c.bg, borderColor: c.line, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text variant="body" tone={value.trim() ? "default" : "muted"} numberOfLines={1} style={styles.flex}>
        {modelLabel(value)}
      </Text>
      <ChevronDown size={20} color={c.textMuted} strokeWidth={1.75} />
    </Pressable>
  );
}

function ModelPicker({
  open,
  title,
  value,
  list,
  onRetryList,
  onClose,
  onPick,
}: {
  open: boolean;
  title: string;
  value: string;
  list: ModelList;
  onRetryList: () => void;
  onClose: () => void;
  onPick: (model: string) => void;
}) {
  const { c } = useTheme();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const models = list.kind === "ready" ? list.models : [];
  const { shown, total } = filterModels(models, query);
  const typed = query.trim();
  const showTyped = typed.length > 0 && !models.includes(typed);
  const check = <Check size={20} color={c.text} strokeWidth={1.75} />;

  return (
    <Sheet open={open} onClose={onClose} title={title} snapPoints={["85%"]} scrollable>
      <View style={styles.pickerBody}>
        <SheetField
          label="Search or type a model id"
          value={query}
          onChangeText={setQuery}
          placeholder="gpt-4o-mini"
        />
        <View>
          {showTyped ? (
            <ListRow title={`Use "${typed}"`} subtitle="Not in the provider's list" onPress={() => onPick(typed)} divider />
          ) : null}
          <ListRow
            title="Server default"
            subtitle="Uses the server's OPENAI_MODEL"
            trailing={value.trim() ? null : check}
            chevron={false}
            onPress={() => onPick("")}
            divider={shown.length > 0}
          />
          {shown.map((m, i) => (
            <ListRow
              key={m}
              title={m}
              trailing={m === value ? check : null}
              chevron={false}
              onPress={() => onPick(m)}
              divider={i < shown.length - 1}
            />
          ))}
        </View>
        {list.kind === "loading" ? (
          <View style={styles.skeletons}>
            <Skeleton height={20} />
            <Skeleton height={20} />
            <Skeleton height={20} />
          </View>
        ) : null}
        {list.kind === "error" ? (
          <View style={styles.listError}>
            <Text variant="caption" tone="muted">
              {list.message} You can still type a model id above.
            </Text>
            <Button label="Retry" variant="ghost" onPress={onRetryList} />
          </View>
        ) : null}
        {list.kind === "ready" && total > shown.length ? (
          <Text variant="caption" tone="muted">
            {`Showing ${shown.length} of ${total}. Search to narrow the list.`}
          </Text>
        ) : null}
        {list.kind === "ready" && models.length > 0 && total === 0 && !showTyped ? (
          <Text variant="caption" tone="muted">
            No model matches.
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: tokens.space[3] },
  card: { gap: tokens.space[3] },
  cardHead: { gap: 2 },
  modelBtn: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  testRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  pickerBody: { gap: tokens.space[4] },
  skeletons: { gap: tokens.space[3] },
  listError: { gap: tokens.space[2] },
});
