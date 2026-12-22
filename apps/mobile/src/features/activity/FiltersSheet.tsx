import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { Source } from "@expense/shared";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import type { FilterState, SortKey } from "../../filters/filters";
import { Button, Chip, SegmentedControl, Sheet, Text } from "../../ui";
import { parseAmountInput } from "./customRange";
import { SORT_LABELS, SOURCE_LABELS, paymentLabel } from "./FilterBar";
import { SheetField } from "./SheetField";

export type FiltersSheetProps = {
  open: boolean;
  value: FilterState;
  onApply: (f: FilterState) => void;
  onClose: () => void;
  categories: string[];
  paymentMethods: string[];
  /** Live result count for the draft filters (debounced). */
  resultCount?: (f: FilterState) => Promise<number>;
  /** Show the Sort section. Default true; Insights has no list to sort. */
  showSort?: boolean;
};

const SORTS = (["newest", "oldest", "highest", "lowest"] as const).map((v) => ({
  value: v,
  label: SORT_LABELS[v],
}));
const SOURCES: Source[] = ["text", "image", "voice"];
const COUNT_DEBOUNCE_MS = 250;

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

const amountText = (n: number | undefined) => (n === undefined ? "" : String(n));

/** Draft + typed amounts → filters, swapping min/max if reversed. */
function withAmounts(draft: FilterState, minText: string, maxText: string): FilterState {
  let min = parseAmountInput(minText);
  let max = parseAmountInput(maxText);
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  return { ...draft, minAmount: min, maxAmount: max };
}

function resultsLabel(n: number | null): string {
  if (n === null) return "Show results";
  return n === 1 ? "Show 1 result" : `Show ${n} results`;
}

/**
 * Category, payment, source, amount and sort filters, edited as a draft and
 * applied together. Reused by Activity, Insights and Ask.
 */
export function FiltersSheet({
  open,
  value,
  onApply,
  onClose,
  categories,
  paymentMethods,
  resultCount,
  showSort = true,
}: FiltersSheetProps) {
  const { mode } = useTheme();
  const [draft, setDraft] = useState<FilterState>(value);
  const [minText, setMinText] = useState("");
  const [maxText, setMaxText] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const seq = useRef(0);

  // Start each session from the applied filters.
  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setMinText(amountText(value.minAmount));
    setMaxText(amountText(value.maxAmount));
    setCount(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = withAmounts(draft, minText, maxText);
  const nextKey = JSON.stringify(next);

  useEffect(() => {
    if (!open || !resultCount) return;
    const id = ++seq.current;
    const t = setTimeout(() => {
      resultCount(next)
        .then((n) => id === seq.current && setCount(n))
        .catch(() => id === seq.current && setCount(null));
    }, COUNT_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, nextKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // "unknown" (no payment method) is always offered.
  const payments = paymentMethods.includes("unknown")
    ? paymentMethods
    : [...paymentMethods, "unknown"];

  const reset = () => {
    setDraft({
      ...draft,
      categories: [],
      paymentMethods: [],
      sources: [],
      minAmount: undefined,
      maxAmount: undefined,
      sort: "newest",
    });
    setMinText("");
    setMaxText("");
  };

  const footer = (
    <View style={styles.footer}>
      <Button label="Reset" variant="ghost" onPress={reset} />
      <Button
        label={resultsLabel(resultCount ? count : null)}
        onPress={() => {
          onApply(next);
          onClose();
        }}
        style={styles.apply}
      />
    </View>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Filters" snapPoints={["85%"]} scrollable footer={footer}>
      {showSort ? (
        <Section title="Sort">
          <SegmentedControl<SortKey>
            options={SORTS}
            value={draft.sort}
            onChange={(sort) => setDraft((d) => ({ ...d, sort }))}
            accessibilityLabel="Sort"
          />
        </Section>
      ) : null}

      {categories.length > 0 ? (
        <Section title="Category">
          <View style={styles.wrap}>
            {categories.map((cat) => (
              <Chip
                key={cat}
                label={cat}
                dot={categoryColor(cat, mode).fg}
                selected={draft.categories.includes(cat)}
                onPress={() => setDraft((d) => ({ ...d, categories: toggle(d.categories, cat) }))}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Payment">
        <View style={styles.wrap}>
          {payments.map((pm) => (
            <Chip
              key={pm}
              label={paymentLabel(pm)}
              selected={draft.paymentMethods.includes(pm)}
              onPress={() =>
                setDraft((d) => ({ ...d, paymentMethods: toggle(d.paymentMethods, pm) }))
              }
            />
          ))}
        </View>
      </Section>

      <Section title="Source">
        <View style={styles.wrap}>
          {SOURCES.map((src) => (
            <Chip
              key={src}
              label={SOURCE_LABELS[src]}
              selected={draft.sources.includes(src)}
              onPress={() => setDraft((d) => ({ ...d, sources: toggle(d.sources, src) }))}
            />
          ))}
        </View>
      </Section>

      <Section title="Amount">
        <View style={styles.fields}>
          <SheetField
            label="Min"
            value={minText}
            onChangeText={setMinText}
            placeholder="0"
            keyboardType="decimal-pad"
          />
          <SheetField
            label="Max"
            value={maxText}
            onChangeText={setMaxText}
            placeholder="Any"
            keyboardType="decimal-pad"
          />
        </View>
      </Section>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space[3], paddingBottom: tokens.space[6] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  fields: { flexDirection: "row", gap: tokens.space[3] },
  footer: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  apply: { flex: 1 },
});
