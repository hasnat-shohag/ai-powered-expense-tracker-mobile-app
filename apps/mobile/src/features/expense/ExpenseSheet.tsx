import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import BellRing from "lucide-react-native/icons/bell-ring";
import Camera from "lucide-react-native/icons/camera";
import CreditCard from "lucide-react-native/icons/credit-card";
import KeyboardIcon from "lucide-react-native/icons/keyboard";
import MessageSquareText from "lucide-react-native/icons/message-square-text";
import Mic from "lucide-react-native/icons/mic";
import Paperclip from "lucide-react-native/icons/paperclip";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import type { Expense } from "@expense/shared";
import { distinctCategories, getExpenseById } from "../../db/expenses";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useFlash } from "../../navigation/flash";
import { useBumpReload } from "../../navigation/reload";
import { deleteExpense, editExpense } from "../../services/expenses";
import { Amount, Button, IconButton, Skeleton, Text, hasText } from "../../ui";
import { CategorySheet } from "../review/CategorySheet";
import { DateSheet } from "../review/DateSheet";
import { categoryOptions } from "../review/draftModel";
import { AmountField, CategoryField, DateField, NoteField, PaymentField } from "./ExpenseFields";
import { detailDate, editErrors, sourceLabel } from "./expenseModel";

export type ExpenseSheetProps = {
  id: string;
  onClose: () => void;
  /** Admin canonical categories, listed first in the picker (Phase 5). */
  canonicalCategories?: string[];
};

const SOURCE_ICON: Record<Expense["source"], LucideIcon> = {
  text: KeyboardIcon,
  voice: Mic,
  image: Camera,
  sms: MessageSquareText,
  notification: BellRing,
};

type Picker = "category" | "date" | null;

/**
 * Expense detail: a read view first, with an Edit toggle that swaps in inline
 * fields (the same ones Review uses). Saves and deletes go through the
 * offline-first service, then refresh the shell, toast, and close.
 */
export function ExpenseSheet({ id, onClose, canonicalCategories = [] }: ExpenseSheetProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [expense, setExpense] = useState<Expense | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    getExpenseById(id)
      .then((e) => {
        if (!alive) return;
        if (e && !e.deletedAt) setExpense(e);
        else setMissing(true);
      })
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (missing) onClose();
  }, [missing, onClose]);

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: c.surface, paddingTop: Platform.OS === "ios" ? 0 : insets.top },
      ]}
    >
      <View style={[styles.handle, { backgroundColor: c.line }]} />
      {expense ? (
        <Loaded expense={expense} onClose={onClose} canonicalCategories={canonicalCategories} />
      ) : (
        <View style={styles.loading}>
          <Skeleton height={32} width="50%" />
          <Skeleton height={56} />
          <Skeleton height={56} />
        </View>
      )}
    </View>
  );
}

function Loaded({
  expense,
  onClose,
  canonicalCategories,
}: {
  expense: Expense;
  onClose: () => void;
  canonicalCategories: string[];
}) {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const flash = useFlash();
  const bumpReload = useBumpReload();
  const [shown, setShown] = useState<Expense>(expense);
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState<Expense>(expense);
  const [picker, setPicker] = useState<Picker>(null);
  const [existing, setExisting] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set synchronously so two taps in one frame cannot both start a write.
  const inFlight = useRef(false);

  useEffect(() => {
    if (!editing) return;
    let alive = true;
    distinctCategories()
      .then((cats) => alive && setExisting(cats))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [editing]);

  const options = useMemo(
    () => categoryOptions(canonicalCategories, existing, [working.category]),
    [canonicalCategories, existing, working.category],
  );
  const errors = editErrors(working);
  const valid = !errors.amount && !errors.category;

  const startEdit = () => {
    setWorking(shown);
    setError(null);
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setPicker(null);
    setError(null);
  };

  const finish = (message: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    bumpReload();
    flash(message);
    onClose();
  };

  const save = async () => {
    if (inFlight.current || !valid) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await editExpense(expense.id, {
        amount: working.amount,
        category: working.category.trim(),
        note: working.note.trim(),
        paymentMethod: working.paymentMethod,
        spentAt: working.spentAt,
      });
      finish("Saved");
    } catch {
      inFlight.current = false;
      setBusy(false);
      setError("Could not save. Try again.");
    }
  };

  const doDelete = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await deleteExpense(expense.id);
      finish("Deleted");
    } catch {
      inFlight.current = false;
      setBusy(false);
      setError("Could not delete. Try again.");
    }
  };

  const confirmDelete = () => {
    if (inFlight.current) return;
    Alert.alert("Delete this expense?", "This removes it from all your devices.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void doDelete() },
    ]);
  };

  const tone = categoryColor(shown.category, mode, canonicalCategories);
  const SourceIcon = SOURCE_ICON[shown.source];

  return (
    <BottomSheetModalProvider>
      <View style={styles.flex}>
        <View style={styles.header}>
          <Text variant="heading" accessibilityRole="header" style={styles.flex}>
            {editing ? "Edit expense" : "Expense"}
          </Text>
          <IconButton icon={X} label="Close" onPress={onClose} variant="filled" />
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
            {editing ? (
              <View style={styles.group}>
                <CategoryField
                  value={working.category}
                  error={errors.category}
                  canonicalCategories={canonicalCategories}
                  onPress={() => setPicker("category")}
                />
                {errors.category ? (
                  <Text variant="caption" tone="negative">
                    {errors.category}
                  </Text>
                ) : null}
                <AmountField
                  amount={working.amount}
                  currency={working.currency}
                  label="Amount"
                  hint={errors.amount}
                  onChange={(amount) => setWorking((w) => ({ ...w, amount }))}
                />
                {errors.amount ? (
                  <Text variant="caption" tone="negative">
                    {errors.amount}
                  </Text>
                ) : null}
                <NoteField
                  value={working.note}
                  label="Note"
                  onChange={(note) => setWorking((w) => ({ ...w, note }))}
                />
                <DateField spentAt={working.spentAt} onPress={() => setPicker("date")} />
                <PaymentField
                  value={working.paymentMethod}
                  onChange={(paymentMethod) => setWorking((w) => ({ ...w, paymentMethod }))}
                />
                {error ? (
                  <Text variant="label" tone="negative" accessibilityLiveRegion="polite">
                    {error}
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.group}>
                <Amount value={shown.amount} currency={shown.currency} variant="display" />
                <View style={[styles.catPill, { backgroundColor: tone.bg }]}>
                  <View style={[styles.dot, { backgroundColor: tone.fg }]} />
                  <Text variant="label" color={tone.fg} numberOfLines={1}>
                    {shown.category}
                  </Text>
                </View>
                {hasText(shown.note) ? <Text variant="body">{shown.note}</Text> : null}
                <View style={[styles.rows, { borderTopColor: c.line }]}>
                  <InfoRow icon={CalendarClock} text={detailDate(shown.spentAt)} />
                  {hasText(shown.paymentMethod) ? (
                    <InfoRow icon={CreditCard} text={shown.paymentMethod} />
                  ) : null}
                  <InfoRow icon={SourceIcon} text={sourceLabel(shown.source)} />
                  {shown.receiptKey ? <InfoRow icon={Paperclip} text="Receipt attached" /> : null}
                </View>
                {error ? (
                  <Text variant="label" tone="negative" accessibilityLiveRegion="polite">
                    {error}
                  </Text>
                ) : null}
              </View>
            )}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                paddingBottom: insets.bottom + tokens.space[3],
                borderTopColor: c.line,
                backgroundColor: c.surface,
              },
            ]}
          >
            {editing ? (
              <View style={styles.actions}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={cancelEdit}
                  disabled={busy}
                  style={styles.flex}
                />
                <Button
                  label="Save"
                  onPress={() => void save()}
                  disabled={!valid}
                  loading={busy}
                  style={styles.flex}
                  accessibilityHint={valid ? undefined : "Fix the highlighted fields first"}
                />
              </View>
            ) : (
              <>
                <Button label="Edit" onPress={startEdit} disabled={busy} fullWidth />
                <Button
                  label="Delete expense"
                  variant="dangerGhost"
                  onPress={confirmDelete}
                  disabled={busy}
                  fullWidth
                />
              </>
            )}
          </View>
        </KeyboardAvoidingView>

        <CategorySheet
          open={picker === "category"}
          value={working.category}
          options={options}
          canonicalCategories={canonicalCategories}
          onPick={(cat) => {
            setWorking((w) => ({ ...w, category: cat }));
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
        <DateSheet
          open={picker === "date"}
          value={working.spentAt}
          onPick={(iso) => {
            setWorking((w) => ({ ...w, spentAt: iso }));
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      </View>
    </BottomSheetModalProvider>
  );
}

function InfoRow({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  const { c } = useTheme();
  return (
    <View style={styles.infoRow}>
      <Icon size={20} color={c.textMuted} strokeWidth={1.75} />
      <Text variant="body" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    borderTopLeftRadius: tokens.radius.lg,
    borderTopRightRadius: tokens.radius.lg,
    overflow: "hidden",
  },
  flex: { flex: 1 },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: tokens.space[2],
  },
  loading: { padding: tokens.space.inset, gap: tokens.space[3], paddingTop: tokens.space[6] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    paddingBottom: tokens.space[2],
  },
  body: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[2],
    paddingBottom: tokens.space[6],
  },
  group: { gap: tokens.space[3] },
  catPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    minHeight: 32,
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.pill,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rows: {
    marginTop: tokens.space[2],
    paddingTop: tokens.space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  infoRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  footer: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    gap: tokens.space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: "row", gap: tokens.space[3] },
});
