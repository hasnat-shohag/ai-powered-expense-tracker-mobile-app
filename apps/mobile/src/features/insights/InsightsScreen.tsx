import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import ChartColumn from "lucide-react-native/icons/chart-column";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import MessageCircle from "lucide-react-native/icons/message-circle";
import SearchX from "lucide-react-native/icons/search-x";
import {
  countExpenses,
  distinctCategories,
  distinctPaymentMethods,
  spentMonths,
  summarize,
} from "../../db/expenses";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { activeFilterCount, DEFAULT_FILTERS, type FilterState } from "../../filters/filters";
import { comparableWindow, comparedWithLabel, periodLabel, type MonthKey, type Period } from "../../filters/period";
import { useReloadToken } from "../../navigation/reload";
import type { RootParams } from "../../navigation/types";
import { Amount, Button, EmptyState, IconButton, Skeleton, Surface, Text } from "../../ui";
import { FilterBar } from "../activity/FilterBar";
import { FiltersSheet } from "../activity/FiltersSheet";
import { PeriodSheet } from "../activity/PeriodSheet";
import { CategoryBreakdown } from "./CategoryBreakdown";
import { buildInsights, dayLabel, type Insights } from "./insightsModel";
import { TrendChart } from "./TrendChart";

type Data = {
  /** The filters this data was loaded for. */
  filters: FilterState;
  /** Baseline it was compared with (cut to the same elapsed days for an open period); null for all time. */
  previous: { full: Period; partial: boolean } | null;
  model: Insights;
};

/** Insights has no list and no search field: search and sort never apply here. */
function normalize(f: FilterState): FilterState {
  return { ...f, search: "", sort: "newest" };
}

const clearedFilters = (f: FilterState): FilterState => ({
  ...f,
  categories: [],
  paymentMethods: [],
  sources: [],
  minAmount: undefined,
  maxAmount: undefined,
});

function InsightsSkeleton() {
  return (
    <View style={styles.sections}>
      <Skeleton height={196} radius="lg" />
      <Skeleton height={232} radius="lg" />
      <Skeleton height={240} radius="lg" />
    </View>
  );
}

/** Change vs the previous period, colored like the rest of the app (up = negative). */
function DeltaLine({
  pct,
  previous,
}: {
  pct: number | null;
  previous: { full: Period; partial: boolean } | null;
}) {
  if (!previous) return null;
  const label = comparedWithLabel(periodLabel(previous.full), previous.partial);
  if (pct === null) {
    return (
      <Text variant="label" tone="muted">
        Nothing to compare with {label}
      </Text>
    );
  }
  if (pct === 0) {
    return (
      <Text variant="label" tone="muted">
        Same as {label}
      </Text>
    );
  }
  const up = pct > 0;
  return (
    <Text
      variant="label"
      tone={up ? "negative" : "positive"}
      tabular
      accessibilityLabel={`${up ? "Up" : "Down"} ${Math.abs(pct)} percent vs ${label}`}
    >
      {up ? "▲" : "▼"} {Math.abs(pct)}% vs {label}
    </Text>
  );
}

/**
 * Insights: spend analytics for a period and filters. Hero total with change
 * vs the previous period, average per day and biggest day; a daily or weekly
 * bar chart; categories with their change. Reads local SQLite only.
 */
export function InsightsScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const route = useRoute<RouteProp<RootParams, "Insights">>();
  const incoming = route.params?.filters;

  const [filters, setFilters] = useState<FilterState>(() =>
    normalize({ ...DEFAULT_FILTERS, ...incoming }),
  );
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [payments, setPayments] = useState<string[]>([]);
  const [months, setMonths] = useState<MonthKey[]>([]);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const seq = useRef(0);
  const mounted = useRef(true);
  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const id = ++seq.current;
    const f = filtersRef.current;
    // An open period compares with the same elapsed days of the previous one.
    const compare = comparableWindow(f.period, new Date());
    const previous = compare ? { full: compare.full, partial: compare.partial } : null;
    try {
      const [cur, prev] = await Promise.all([
        summarize(f),
        compare ? summarize({ ...f, period: compare.period }) : Promise.resolve(null),
      ]);
      if (id !== seq.current || !mounted.current) return; // a newer request won
      setData({ filters: f, previous, model: buildInsights(cur, prev, f.period) });
      setError(false);
    } catch {
      if (id === seq.current && mounted.current) setError(true);
    }
  }, []);

  const loadMeta = useCallback(() => {
    distinctCategories().then((v) => mounted.current && setCategories(v)).catch(() => {});
    distinctPaymentMethods().then((v) => mounted.current && setPayments(v)).catch(() => {});
    spentMonths().then((v) => mounted.current && setMonths(v)).catch(() => {});
  }, []);

  // First load + every refocus (e.g. back from an edited expense), silently.
  useFocusEffect(
    useCallback(() => {
      void load();
      loadMeta();
    }, [load, loadMeta]),
  );

  // Filter changes (the focus effect covered the first mount).
  const firstFilters = useRef(true);
  useEffect(() => {
    if (firstFilters.current) {
      firstFilters.current = false;
      return;
    }
    void load();
  }, [filters, load]);

  // Filters passed in again by navigation merge over the current ones.
  const appliedIncoming = useRef(incoming);
  useEffect(() => {
    if (!incoming || incoming === appliedIncoming.current) return;
    appliedIncoming.current = incoming;
    setFilters((f) => normalize({ ...f, ...incoming }));
  }, [incoming]);

  // Shell reload (e.g. after a local wipe).
  const reloadToken = useReloadToken();
  const lastToken = useRef(reloadToken);
  useEffect(() => {
    if (reloadToken === lastToken.current) return;
    lastToken.current = reloadToken;
    void load();
    loadMeta();
  }, [reloadToken, load, loadMeta]);

  const setPeriod = useCallback((period: Period) => setFilters((f) => ({ ...f, period })), []);
  const applyFilters = useCallback(
    (next: FilterState) => setFilters((f) => normalize({ ...next, period: f.period })),
    [],
  );
  const resultCount = useCallback((f: FilterState) => countExpenses(f), []);

  const shown = data;
  const stale = !!data && data.filters !== filters;
  const period = filters.period;

  const askAboutThis = () => nav.navigate("Tabs", { screen: "Ask", params: { period } });
  const openCategory = (key: string) => {
    const base = shown?.filters ?? filters;
    nav.navigate("Tabs", {
      screen: "Activity",
      params: { filters: { ...base, categories: [key] } },
    });
  };

  const chartKey = useMemo(() => (shown ? JSON.stringify(shown.filters) : ""), [shown]);

  let body;
  if (!shown && error) {
    body = (
      <View style={styles.message}>
        <Text variant="body" tone="negative">
          Could not load insights.
        </Text>
        <Button label="Try again" variant="secondary" onPress={() => void load()} />
      </View>
    );
  } else if (!shown) {
    body = <InsightsSkeleton />;
  } else if (shown.model.count === 0) {
    const label = periodLabel(shown.filters.period);
    const narrowed = activeFilterCount(shown.filters) > 0;
    body = (
      <View style={stale && styles.stale}>
        {narrowed ? (
          <EmptyState
            icon={SearchX}
            title="No spending matches"
            body={`Nothing in ${label} fits these filters.`}
            action={{ label: "Clear filters", onPress: () => setFilters(clearedFilters) }}
          />
        ) : (
          <EmptyState
            icon={ChartColumn}
            title={`No spending in ${label}`}
            action={{ label: "Change period", onPress: () => setPeriodOpen(true) }}
          />
        )}
      </View>
    );
  } else {
    const m = shown.model;
    body = (
      <View style={[styles.sections, stale && styles.stale]}>
        {error ? (
          <Text variant="caption" tone="negative">
            Could not refresh. Showing the last loaded data.
          </Text>
        ) : null}

        <Surface radius="lg" padded={tokens.space[5]} style={styles.hero}>
          <Text variant="label" tone="muted">
            Spent
          </Text>
          <Amount
            value={m.total}
            currency={m.currency}
            variant="display"
            numberOfLines={1}
            adjustsFontSizeToFit
          />
          <DeltaLine pct={m.deltaPct} previous={shown.previous} />
          <View style={[styles.stats, { borderTopColor: c.line }]}>
            <View style={styles.stat}>
              <Text variant="label" tone="muted">
                Avg per day
              </Text>
              <Amount value={Math.round(m.avgPerDay)} currency={m.currency} variant="heading" numberOfLines={1} />
            </View>
            {m.biggestDay ? (
              <View style={styles.stat}>
                <Text variant="label" tone="muted">
                  Biggest day
                </Text>
                <Amount value={m.biggestDay.total} currency={m.currency} variant="heading" numberOfLines={1} />
                <Text variant="caption" tone="muted">
                  {dayLabel(m.biggestDay.day)}
                </Text>
              </View>
            ) : null}
          </View>
        </Surface>

        <TrendChart key={chartKey} buckets={m.daily} bucket={m.bucket} currency={m.currency} />

        <CategoryBreakdown
          categories={m.categories}
          currency={m.currency}
          onPressCategory={openCategory}
        />

        <Button label="Ask about this" icon={MessageCircle} variant="secondary" fullWidth onPress={askAboutThis} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + tokens.space[2] }]}>
        <View style={styles.titleRow}>
          <IconButton icon={ChevronLeft} label="Back" size={24} onPress={() => nav.goBack()} />
          <Text variant="title" accessibilityRole="header">
            Insights
          </Text>
        </View>
        <FilterBar
          filters={filters}
          onChange={(f) => setFilters(normalize(f))}
          onOpenPeriod={() => setPeriodOpen(true)}
          onOpenFilters={() => setFiltersOpen(true)}
        />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + tokens.space[8] },
        ]}
      >
        {body}
      </ScrollView>

      <PeriodSheet
        open={periodOpen}
        value={filters.period}
        onChange={setPeriod}
        onClose={() => setPeriodOpen(false)}
        monthsWithData={months}
      />
      <FiltersSheet
        open={filtersOpen}
        value={filters}
        onApply={applyFilters}
        onClose={() => setFiltersOpen(false)}
        categories={categories}
        paymentMethods={payments}
        resultCount={resultCount}
        showSort={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: tokens.space[3], paddingBottom: tokens.space[3] },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[1],
    paddingLeft: tokens.space[2],
    paddingRight: tokens.space.inset,
  },
  content: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2] },
  sections: { gap: tokens.space[4] },
  hero: { gap: tokens.space[1] },
  stats: {
    flexDirection: "row",
    gap: tokens.space[4],
    marginTop: tokens.space[4],
    paddingTop: tokens.space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stat: { flex: 1, gap: 2 },
  message: { gap: tokens.space[3], paddingVertical: tokens.space[6] },
  stale: { opacity: 0.6 },
});
