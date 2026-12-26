import CalendarDays from "lucide-react-native/icons/calendar-days";
import Search from "lucide-react-native/icons/search";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import X from "lucide-react-native/icons/x";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import type { Source } from "@expense/shared";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { activeFilterCount, type FilterState, type SortKey } from "../../filters/filters";
import { periodLabel } from "../../filters/period";
import { formatAmount } from "../../lib/amount";
import { Chip, Text } from "../../ui";

export const SOURCE_LABELS: Record<Source, string> = {
  text: "Text",
  image: "Photo",
  voice: "Voice",
  sms: "SMS",
  notification: "App alert",
};

export const SORT_LABELS: Record<SortKey, string> = {
  newest: "Newest",
  oldest: "Oldest",
  highest: "Highest",
  lowest: "Lowest",
};

/** Display label for a payment method key ("unknown" is the NULL bucket). */
export function paymentLabel(pm: string): string {
  return pm === "unknown" ? "Unknown" : pm;
}

export type FilterBarProps = {
  /** The search field renders only when `onSearchChange` is given (Insights hides it). */
  search?: string;
  onSearchChange?: (text: string) => void;
  filters: FilterState;
  onChange: (f: FilterState) => void;
  onOpenPeriod: () => void;
  onOpenFilters: () => void;
};

type Applied = { key: string; label: string; remove: (f: FilterState) => FilterState };

/** One removable chip per narrowing filter (period lives in its own chip). */
function appliedFilters(f: FilterState): Applied[] {
  const out: Applied[] = [];
  for (const cat of f.categories) {
    out.push({
      key: `c:${cat}`,
      label: cat,
      remove: (s) => ({ ...s, categories: s.categories.filter((x) => x !== cat) }),
    });
  }
  for (const pm of f.paymentMethods) {
    out.push({
      key: `p:${pm}`,
      label: paymentLabel(pm),
      remove: (s) => ({ ...s, paymentMethods: s.paymentMethods.filter((x) => x !== pm) }),
    });
  }
  for (const src of f.sources) {
    out.push({
      key: `s:${src}`,
      label: SOURCE_LABELS[src],
      remove: (s) => ({ ...s, sources: s.sources.filter((x) => x !== src) }),
    });
  }
  if (f.minAmount !== undefined) {
    out.push({
      key: "min",
      label: `From ${formatAmount(f.minAmount)}`,
      remove: (s) => ({ ...s, minAmount: undefined }),
    });
  }
  if (f.maxAmount !== undefined) {
    out.push({
      key: "max",
      label: `Up to ${formatAmount(f.maxAmount)}`,
      remove: (s) => ({ ...s, maxAmount: undefined }),
    });
  }
  if (f.sort !== "newest") {
    out.push({
      key: "sort",
      label: `${SORT_LABELS[f.sort]} first`,
      remove: (s) => ({ ...s, sort: "newest" }),
    });
  }
  return out;
}

function RemovableChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onRemove}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={`Remove filter ${label}`}
      style={({ pressed }) => [
        styles.removable,
        { backgroundColor: c.surfaceRaised, borderColor: c.line, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text variant="label" numberOfLines={1}>
        {label}
      </Text>
      <X size={14} strokeWidth={1.75} color={c.textMuted} />
    </Pressable>
  );
}

/** Activity header controls: search, period chip, filters chip, applied filters. */
export function FilterBar({
  search = "",
  onSearchChange,
  filters,
  onChange,
  onOpenPeriod,
  onOpenFilters,
}: FilterBarProps) {
  const { c } = useTheme();
  // Search has its own field, so the Filters badge counts the sheet's filters only.
  const sheetCount = activeFilterCount({ ...filters, search: "" });
  const applied = appliedFilters(filters);

  return (
    <View style={styles.wrap}>
      {onSearchChange ? (
        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Search size={20} strokeWidth={1.75} color={c.textMuted} />
          <TextInput
            value={search}
            onChangeText={onSearchChange}
            placeholder="Search notes and categories"
            placeholderTextColor={c.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search expenses"
            selectionColor={c.text}
            style={[styles.input, { color: c.text, fontFamily: fontFamily["400"] }]}
          />
          {search !== "" ? (
            <Pressable
              onPress={() => onSearchChange("")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.clear}
            >
              <X size={18} strokeWidth={1.75} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.chips}>
        <Chip
          icon={CalendarDays}
          label={periodLabel(filters.period)}
          onPress={onOpenPeriod}
          style={styles.periodChip}
        />
        <Chip
          icon={SlidersHorizontal}
          label="Filters"
          count={sheetCount > 0 ? sheetCount : null}
          selected={sheetCount > 0}
          onPress={onOpenFilters}
        />
      </View>

      {applied.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.applied}
          keyboardShouldPersistTaps="handled"
        >
          {applied.map((a) => (
            <RemovableChip key={a.key} label={a.label} onRemove={() => onChange(a.remove(filters))} />
          ))}
          <Pressable
            onPress={() =>
              onChange({
                ...filters,
                categories: [],
                paymentMethods: [],
                sources: [],
                minAmount: undefined,
                maxAmount: undefined,
                sort: "newest",
              })
            }
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
            style={styles.clearAll}
          >
            <Text variant="label" tone="muted">
              Clear all
            </Text>
          </Pressable>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.space[3] },
  search: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    paddingLeft: tokens.space[4],
    paddingRight: tokens.space[2],
    marginHorizontal: tokens.space.inset,
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 44,
    fontSize: tokens.type.body.fontSize,
    paddingVertical: 0,
  },
  clear: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  chips: {
    flexDirection: "row",
    gap: tokens.space[2],
    paddingHorizontal: tokens.space.inset,
  },
  periodChip: { flexShrink: 1 },
  applied: {
    gap: tokens.space[2],
    paddingHorizontal: tokens.space.inset,
    alignItems: "center",
  },
  removable: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[1],
    paddingLeft: tokens.space[3],
    paddingRight: tokens.space[2],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  clearAll: { minHeight: 44, justifyContent: "center", paddingHorizontal: tokens.space[2] },
});
