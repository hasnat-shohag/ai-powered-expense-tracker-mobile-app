import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import FileQuestion from "lucide-react-native/icons/file-question-mark";
import X from "lucide-react-native/icons/x";
import type { Expense } from "@expense/shared";
import { distinctCategories } from "../../db/expenses";
import { saveDraft, type Draft } from "../../drain";
import { skippedLabel } from "../../drain/partial";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { useBumpReload } from "../../navigation/reload";
import { requestSync } from "../../sync/engine";
import { Button, EmptyState, IconButton, Text } from "../../ui";
import { CategorySheet } from "./CategorySheet";
import { DateSheet } from "./DateSheet";
import { DraftCard, type DraftPatch } from "./DraftCard";
import { canSave, categoryOptions, cleanRow, rowErrors, saveLabel } from "./draftModel";

export type ReviewScreenProps = {
  draft: Draft;
  /** Cancel or after save: the caller returns to Home. */
  onDone: () => void;
  /** Admin canonical categories, listed first in the picker (Phase 5). */
  canonicalCategories?: string[];
};

type Editing = { id: string; field: "category" | "date" } | null;

/**
 * Review: every parsed row as an editable card. The LLM's rows are a draft,
 * never trusted blindly: the user corrects fields, drops rows, then saves. Save
 * writes the kept rows to SQLite + outbox in one transaction and clears the
 * drained captures and their images. Cancel leaves the captures queued.
 */
export function ReviewScreen({ draft, onDone, canonicalCategories = [] }: ReviewScreenProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const flash = useFlash();
  const bumpReload = useBumpReload();
  const [items, setItems] = useState<Expense[]>(draft.items);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [existing, setExisting] = useState<string[]>([]);
  const [editing, setEditing] = useState<Editing>(null);

  useEffect(() => {
    let alive = true;
    distinctCategories()
      .then((cats) => alive && setExisting(cats))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo(
    () => categoryOptions(canonicalCategories, existing, items.map((x) => x.category)),
    [canonicalCategories, existing, items],
  );

  const patch = (id: string, p: DraftPatch) =>
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));

  const editingItem = editing ? items.find((x) => x.id === editing.id) ?? null : null;
  const fromMessages = !!draft.sms;
  const valid = canSave(items);
  const empty = items.length === 0;

  // Set synchronously before any await: a second tap in the same frame sees
  // it even though `busy` state has not re-rendered yet.
  const saving = useRef(false);
  const save = async () => {
    if (!valid || busy || saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      const clean = items.map(cleanRow);
      await saveDraft(clean, draft);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      bumpReload();
      requestSync();
      flash(`Saved ${clean.length} ${clean.length === 1 ? "expense" : "expenses"}`);
      onDone();
    } catch {
      setBusy(false);
      setSaveError("Could not save. Try again.");
    } finally {
      saving.current = false;
    }
  };

  // Every message card removed: record them all as not expenses.
  const dismissAll = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      await saveDraft([], draft);
      bumpReload();
      onDone();
    } catch {
      setSaveError("Could not save. Try again.");
    } finally {
      saving.current = false;
    }
  };

  // Own sheet host: Review is a native modal, and on iOS sheets portaled to the
  // app-root provider would render underneath it.
  return (
    <BottomSheetModalProvider>
      <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text variant="title" accessibilityRole="header">
              Review
            </Text>
            {!empty ? (
              <Text variant="label" tone="muted">
                {fromMessages
                  ? "From your bank and wallet messages. Remove any that aren't expenses."
                  : "Check each one before saving"}
              </Text>
            ) : null}
            {skippedLabel(draft.skipped ?? 0) ? (
              <Text variant="label" tone="muted">
                {skippedLabel(draft.skipped ?? 0)}
              </Text>
            ) : null}
          </View>
          <IconButton icon={X} label="Close without saving" onPress={onDone} variant="filled" />
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {empty && fromMessages && draft.items.length > 0 ? (
              <EmptyState
                icon={FileQuestion}
                title="None of these are expenses"
                body="They won't be shown again. Close to keep them for later."
                action={{ label: "Done", onPress: () => void dismissAll(), variant: "primary" }}
              />
            ) : empty ? (
              <EmptyState
                icon={FileQuestion}
                title="Nothing to save"
                body="No expenses came back to review. Your captures are still waiting."
                action={{ label: "Close", onPress: onDone }}
              />
            ) : (
              items.map((item, i) => (
                <DraftCard
                  key={item.id}
                  item={item}
                  index={i}
                  errors={rowErrors(item)}
                  canonicalCategories={canonicalCategories}
                  onChange={(p) => patch(item.id, p)}
                  onRemove={() => remove(item.id)}
                  onPickCategory={() => setEditing({ id: item.id, field: "category" })}
                  onPickDate={() => setEditing({ id: item.id, field: "date" })}
                />
              ))
            )}
          </ScrollView>

          {!empty ? (
            <View
              style={[
                styles.footer,
                {
                  paddingBottom: insets.bottom + tokens.space[3],
                  backgroundColor: c.bg,
                  borderTopColor: c.line,
                },
              ]}
            >
              {saveError ? (
                <Text variant="label" tone="negative" accessibilityLiveRegion="polite">
                  {saveError}
                </Text>
              ) : null}
              <Button
                label={saveLabel(items)}
                onPress={() => void save()}
                disabled={!valid}
                loading={busy}
                fullWidth
                accessibilityHint={valid ? undefined : "Fix the highlighted fields first"}
              />
            </View>
          ) : null}
        </KeyboardAvoidingView>

        <CategorySheet
          open={editing?.field === "category" && !!editingItem}
          value={editingItem?.category ?? ""}
          options={options}
          canonicalCategories={canonicalCategories}
          onPick={(cat) => {
            if (editing) patch(editing.id, { category: cat });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
        <DateSheet
          open={editing?.field === "date" && !!editingItem}
          value={editingItem?.spentAt ?? new Date().toISOString()}
          onPick={(iso) => {
            if (editing) patch(editing.id, { spentAt: iso });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      </View>
    </BottomSheetModalProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    paddingBottom: tokens.space[3],
  },
  body: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[2],
    paddingBottom: tokens.space[6],
    gap: tokens.space[3],
  },
  footer: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    gap: tokens.space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
