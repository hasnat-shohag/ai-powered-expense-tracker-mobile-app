import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import type { Expense, ExpenseSummaryResponse } from "@expense/shared";
import Receipt from "lucide-react-native/icons/receipt";
import SearchX from "lucide-react-native/icons/search-x";
import {
  countExpenses,
  distinctCategories,
  distinctPaymentMethods,
  searchExpenses,
  softDeleteExpense,
  spentMonths,
  summarize,
} from "../../db/expenses";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { activeFilterCount, DEFAULT_FILTERS, type FilterState } from "../../filters/filters";
import { periodLabel, type MonthKey, type Period } from "../../filters/period";
import { formatAmount } from "../../lib/amount";
import { TAB_BAR_HEIGHT } from "../../navigation/FloatingTabBar";
import { useReloadToken } from "../../navigation/reload";
import type { TabParams } from "../../navigation/types";
import { requestSync } from "../../sync/engine";
import { Amount, Button, EmptyState, Skeleton, Text, Toast } from "../../ui";
import { ExpenseListItem } from "./ExpenseListItem";
import { FilterBar } from "./FilterBar";
import { FiltersSheet } from "./FiltersSheet";
import { PeriodSheet } from "./PeriodSheet";
import { dayHeaderLabel, dhakaDay, groupByDay } from "./groupByDay";

const PAGE = 30;
const SEARCH_DEBOUNCE_MS = 220;
const UNDO_MS = 4000;
const FOOTER_H = 40;

type Data = {
  /** The filters this data was loaded for. */
  filters: FilterState;
  items: Expense[];
  summary: ExpenseSummaryResponse;
  hasMore: boolean;
};

/** A swipe-deleted row: hidden now, written to the DB when the undo window ends. */
type Pending = { expense: Expense; committed: boolean };

type ToastState = { message: string; undoId?: string } | null;

type Section = { key: string; title: string; total: number | null; data: Expense[] };

const clearedFilters = (f: FilterState): FilterState => ({
  ...f,
  categories: [],
  paymentMethods: [],
  sources: [],
  minAmount: undefined,
  maxAmount: undefined,
  search: "",
  sort: "newest",
});

function ListSkeleton() {
  return (
    <View style={styles.skeleton}>
      {[0, 1].map((g) => (
        <View key={g} style={styles.skeletonGroup}>
          <Skeleton width="30%" height={14} />
          {[0, 1, 2].map((r) => (
            <View key={r} style={styles.skeletonRow}>
              <Skeleton width={36} height={36} radius="sm" />
              <View style={styles.flex}>
                <Skeleton width="60%" height={14} />
                <Skeleton width="40%" height={12} style={styles.skeletonLine} />
              </View>
              <Skeleton width={64} height={14} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Activity: the full ledger for a period, grouped by Dhaka day, with search,
 * a period sheet, a filters sheet and swipe-to-delete with undo. Reads local
 * SQLite only (offline-first).
 */
export function ActivityScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const route = useRoute<RouteProp<TabParams, "Activity">>();
  const incoming = route.params?.filters;

  const [filters, setFilters] = useState<FilterState>(() => ({ ...DEFAULT_FILTERS, ...incoming }));
  const [searchText, setSearchText] = useState(filters.search);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [payments, setPayments] = useState<string[]>([]);
  const [months, setMonths] = useState<MonthKey[] | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [toast, setToast] = useState<ToastState>(null);

  const seq = useRef(0);
  const filtersRef = useRef(filters);
  const dataRef = useRef(data);
  const pendingRef = useRef(pending);
  const loadingMoreRef = useRef(false);
  const mounted = useRef(true);
  const undoTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const committing = useRef(new Set<string>());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRow = useRef<SwipeableMethods | null>(null);

  useEffect(() => {
    filtersRef.current = filters;
    dataRef.current = data;
    pendingRef.current = pending;
  });

  // ---- Loading -------------------------------------------------------------

  /** Replace the list with page 1 (or as many rows as are loaded, to keep scroll). */
  const load = useCallback(async (keepCount = false) => {
    const id = ++seq.current;
    const f = filtersRef.current;
    const loaded = dataRef.current?.filters === f ? dataRef.current.items.length : 0;
    const limit = keepCount ? Math.max(PAGE, loaded) : PAGE;
    try {
      const [items, summary] = await Promise.all([searchExpenses(f, limit), summarize(f)]);
      if (id !== seq.current || !mounted.current) return; // a newer request won
      setData({ filters: f, items, summary, hasMore: items.length === limit });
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

  const loadMore = useCallback(async () => {
    const d = dataRef.current;
    if (!d || !d.hasMore || loadingMoreRef.current || d.items.length === 0) return;
    const id = seq.current;
    const last = d.items[d.items.length - 1]!;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const more = await searchExpenses(d.filters, PAGE, {
        spentAt: last.spentAt,
        amount: last.amount,
        id: last.id,
      });
      if (id !== seq.current || !mounted.current) return; // filters changed meanwhile
      setData((cur) =>
        cur && cur.filters === d.filters
          ? { ...cur, items: [...cur.items, ...more], hasMore: more.length === PAGE }
          : cur,
      );
    } catch {
      // Keep what is loaded; the next scroll retries.
    } finally {
      loadingMoreRef.current = false;
      if (mounted.current) setLoadingMore(false);
    }
  }, []);

  // ---- Delete with undo ------------------------------------------------------

  const hideToast = useCallback(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = null;
    setToast(null);
  }, []);

  const showToast = useCallback((t: NonNullable<ToastState>) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => {
      toastTimer.current = null;
      if (mounted.current) setToast(null);
    }, UNDO_MS);
  }, []);

  /** Write one pending delete to the DB, then refetch silently. */
  const commit = useCallback(
    async (id: string) => {
      const timer = undoTimers.current.get(id);
      if (timer) clearTimeout(timer);
      undoTimers.current.delete(id);
      if (committing.current.has(id)) return;
      committing.current.add(id);
      try {
        await softDeleteExpense(id);
        if (!mounted.current) return;
        setPending((p) => p.map((x) => (x.expense.id === id ? { ...x, committed: true } : x)));
        await load(true);
      } catch {
        if (!mounted.current) return;
        setPending((p) => p.filter((x) => x.expense.id !== id));
        showToast({ message: "Could not delete. Try again." });
      } finally {
        committing.current.delete(id);
      }
    },
    [load, showToast],
  );

  /** Commit every delete still waiting on its undo window. */
  const flushDeletes = useCallback(async () => {
    const waiting = pendingRef.current.filter((p) => !p.committed).map((p) => p.expense.id);
    if (waiting.length === 0) return;
    setToast((t) => (t?.undoId ? null : t));
    await Promise.all(waiting.map((id) => commit(id)));
  }, [commit]);

  const onDelete = useCallback(
    (e: Expense) => {
      openRow.current = null;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      // Only the newest delete can be undone; earlier ones are written now.
      for (const p of pendingRef.current) if (!p.committed) void commit(p.expense.id);
      const next = [...pendingRef.current, { expense: e, committed: false }];
      pendingRef.current = next;
      setPending(next);
      showToast({ message: "Expense deleted", undoId: e.id });
      undoTimers.current.set(
        e.id,
        setTimeout(() => void commit(e.id), UNDO_MS),
      );
    },
    [commit, showToast],
  );

  const undo = useCallback(
    (id: string) => {
      const timer = undoTimers.current.get(id);
      if (timer) clearTimeout(timer);
      undoTimers.current.delete(id);
      if (committing.current.has(id)) return; // too late
      setPending((p) => p.filter((x) => x.expense.id !== id));
      hideToast();
    },
    [hideToast],
  );

  // A committed delete is cleared once the refetched list no longer has it.
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.items.map((e) => e.id));
    if (pending.some((p) => p.committed && !ids.has(p.expense.id))) {
      setPending((p) => p.filter((x) => !x.committed || ids.has(x.expense.id)));
    }
  }, [data, pending]);

  // ---- Triggers ----------------------------------------------------------------

  // First load + every refocus (silent). Leaving the tab writes pending deletes.
  useFocusEffect(
    useCallback(() => {
      void load(true);
      loadMeta();
      return () => {
        openRow.current?.close();
        void flushDeletes();
      };
    }, [load, loadMeta, flushDeletes]),
  );

  // Filter changes (the focus effect covered the first mount).
  const firstFilters = useRef(true);
  useEffect(() => {
    if (firstFilters.current) {
      firstFilters.current = false;
      return;
    }
    void flushDeletes().then(() => load());
  }, [filters, load, flushDeletes]);

  // Debounced search into the filters.
  useEffect(() => {
    if (searchText === filtersRef.current.search) return;
    const t = setTimeout(
      () => setFilters((f) => (f.search === searchText ? f : { ...f, search: searchText })),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  // Filters passed in by navigation (e.g. Home "See all") merge over the current ones.
  const appliedIncoming = useRef(incoming);
  useEffect(() => {
    if (!incoming || incoming === appliedIncoming.current) return;
    appliedIncoming.current = incoming;
    setFilters((f) => ({ ...f, ...incoming }));
    if (incoming.search !== undefined) setSearchText(incoming.search);
  }, [incoming]);

  // Shell reload (e.g. after a local wipe).
  const reloadToken = useReloadToken();
  const lastToken = useRef(reloadToken);
  useEffect(() => {
    if (reloadToken === lastToken.current) return;
    lastToken.current = reloadToken;
    void load(true);
    loadMeta();
  }, [reloadToken, load, loadMeta]);

  // Unmount: write anything still pending, stop timers.
  useEffect(() => {
    mounted.current = true;
    const timers = undoTimers.current;
    return () => {
      mounted.current = false;
      for (const p of pendingRef.current) {
        if (!p.committed && !committing.current.has(p.expense.id)) {
          void softDeleteExpense(p.expense.id).catch(() => {});
        }
      }
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      requestSync(0);
      await flushDeletes();
      await load(true);
      loadMeta();
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  }, [flushDeletes, load, loadMeta]);

  // ---- Derived view -------------------------------------------------------------

  const view = useMemo(() => {
    if (!data) return null;
    const hidden = new Map(pending.map((p) => [p.expense.id, p.expense]));
    const visible = hidden.size ? data.items.filter((e) => !hidden.has(e.id)) : data.items;
    // Hidden rows still counted in the loaded summary are subtracted for display.
    let total = data.summary.total;
    let count = data.summary.count;
    const daily = new Map(data.summary.daily.map((d) => [d.day, d.total]));
    for (const e of data.items) {
      if (!hidden.has(e.id)) continue;
      total -= e.amount;
      count -= 1;
      const day = dhakaDay(e.spentAt);
      const t = daily.get(day);
      if (t !== undefined) daily.set(day, t - e.amount);
    }

    const sort = data.filters.sort;
    let sections: Section[];
    if (sort === "newest" || sort === "oldest") {
      const now = new Date();
      sections = groupByDay(visible).map((g) => ({
        key: g.day,
        title: dayHeaderLabel(g.day, now),
        total: daily.get(g.day) ?? g.total,
        data: g.items,
      }));
    } else {
      sections = visible.length
        ? [{ key: sort, title: sort === "highest" ? "Highest first" : "Lowest first", total: null, data: visible }]
        : [];
    }
    return { sections, total: Math.max(0, total), count: Math.max(0, count), currency: data.summary.currency };
  }, [data, pending]);

  const openExpense = useCallback((e: Expense) => nav.navigate("Expense", { id: e.id }), [nav]);
  const onSwipeOpen = useCallback((row: SwipeableMethods) => {
    if (openRow.current && openRow.current !== row) openRow.current.close();
    openRow.current = row;
  }, []);

  const resultCount = useCallback((f: FilterState) => countExpenses(f), []);
  const setPeriod = useCallback((period: Period) => setFilters((f) => ({ ...f, period })), []);
  const applyFilters = useCallback(
    // The sheet never edits search or period; keep the live ones.
    (next: FilterState) => setFilters((f) => ({ ...next, search: f.search, period: f.period })),
    [],
  );
  const clearAll = () => {
    setSearchText("");
    setFilters((f) => clearedFilters(f));
  };

  const listBottom = TAB_BAR_HEIGHT + insets.bottom + FOOTER_H + tokens.space[4];
  const showAmountDate = data ? data.filters.sort === "highest" || data.filters.sort === "lowest" : false;
  const stale = !!data && data.filters !== filters;
  const undoId = toast?.undoId;

  let body;
  if (!data && error) {
    body = (
      <View style={styles.message}>
        <Text variant="body" tone="negative">
          Could not load expenses.
        </Text>
        <Button label="Try again" variant="secondary" onPress={() => void load()} />
      </View>
    );
  } else if (!data || !view) {
    body = <ListSkeleton />;
  } else if (view.sections.length === 0) {
    const narrowed = activeFilterCount(data.filters) > 0;
    let empty;
    if (!narrowed && months !== null && months.length === 0) {
      empty = (
        <EmptyState
          icon={Receipt}
          title="No expenses yet"
          body="Add one by text, voice or photo."
          action={{ label: "Add expense", onPress: () => nav.navigate("Capture"), variant: "primary" }}
        />
      );
    } else if (narrowed) {
      empty = (
        <EmptyState
          icon={SearchX}
          title="No expenses match"
          body={`Nothing in ${periodLabel(data.filters.period)} fits these filters.`}
          action={{ label: "Clear filters", onPress: clearAll }}
        />
      );
    } else {
      empty = (
        <EmptyState
          icon={Receipt}
          title={`No expenses in ${periodLabel(data.filters.period)}`}
          action={
            data.filters.period.kind === "all"
              ? undefined
              : { label: "Show all time", onPress: () => setPeriod({ kind: "all" }) }
          }
        />
      );
    }
    body = <View style={[styles.emptyWrap, stale && styles.stale]}>{empty}</View>;
  } else {
    body = (
      <SectionList<Expense, Section>
        sections={view.sections}
        keyExtractor={(e) => e.id}
        style={stale ? styles.stale : undefined}
        contentContainerStyle={{ paddingBottom: listBottom }}
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        onScrollBeginDrag={() => openRow.current?.close()}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.textMuted}
            colors={[c.text]}
            progressBackgroundColor={c.surfaceRaised}
          />
        }
        ListHeaderComponent={
          error ? (
            <Text variant="caption" tone="negative" style={styles.inlineError}>
              Could not refresh. Showing the last loaded data.
            </Text>
          ) : null
        }
        renderSectionHeader={({ section }) => (
          <View
            accessibilityRole="header"
            accessible
            style={[styles.sectionHeader, { backgroundColor: c.bg }]}
          >
            <Text variant="label" tone="muted">
              {section.title}
            </Text>
            {section.total !== null ? (
              <Amount
                value={section.total}
                currency={view.currency}
                variant="label"
                tone="muted"
              />
            ) : null}
          </View>
        )}
        renderItem={({ item }) => (
          <ExpenseListItem
            expense={item}
            showDate={showAmountDate}
            onPress={openExpense}
            onDelete={onDelete}
            onSwipeOpen={onSwipeOpen}
          />
        )}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: c.line }]} />
        )}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={c.textMuted} style={styles.more} /> : null
        }
      />
    );
  }

  const summaryText =
    view && view.count > 0
      ? `${view.count} ${view.count === 1 ? "expense" : "expenses"} · ${formatAmount(view.total, view.currency)}`
      : null;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + tokens.space[4] }]}>
        <Text variant="title" accessibilityRole="header" style={styles.title}>
          Activity
        </Text>
        <FilterBar
          search={searchText}
          onSearchChange={setSearchText}
          filters={filters}
          onChange={setFilters}
          onOpenPeriod={() => setPeriodOpen(true)}
          onOpenFilters={() => setFiltersOpen(true)}
        />
      </View>

      <View style={styles.flex}>{body}</View>

      {summaryText ? (
        <View
          pointerEvents="box-none"
          style={[styles.footerWrap, { bottom: TAB_BAR_HEIGHT + insets.bottom }]}
        >
          <View
            accessible
            accessibilityLabel={summaryText}
            style={[styles.footer, { backgroundColor: c.surfaceRaised, borderColor: c.line }]}
          >
            <Text variant="label" tone="muted" tabular numberOfLines={1}>
              {view!.count} {view!.count === 1 ? "expense" : "expenses"}
            </Text>
            <Text variant="label" tone="muted">
              ·
            </Text>
            <Amount value={view!.total} currency={view!.currency} variant="label" weight="600" numberOfLines={1} />
          </View>
        </View>
      ) : null}

      <Toast
        message={toast?.message ?? null}
        action={undoId ? { label: "Undo", onPress: () => undo(undoId) } : undefined}
        bottom={TAB_BAR_HEIGHT + insets.bottom + FOOTER_H + tokens.space[2]}
      />

      <PeriodSheet
        open={periodOpen}
        value={filters.period}
        onChange={setPeriod}
        onClose={() => setPeriodOpen(false)}
        monthsWithData={months ?? []}
      />
      <FiltersSheet
        open={filtersOpen}
        value={filters}
        onApply={applyFilters}
        onClose={() => setFiltersOpen(false)}
        categories={categories}
        paymentMethods={payments}
        resultCount={resultCount}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { gap: tokens.space[3], paddingBottom: tokens.space[3] },
  title: { paddingHorizontal: tokens.space.inset },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[4],
    paddingBottom: tokens.space[2],
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    // Inset past the category tile so dividers line up with the text.
    marginLeft: tokens.space.inset + 36 + tokens.space[3],
  },
  inlineError: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2] },
  more: { paddingVertical: tokens.space[4] },
  message: { gap: tokens.space[3], paddingHorizontal: tokens.space.inset, paddingVertical: tokens.space[6] },
  emptyWrap: { paddingHorizontal: tokens.space.inset },
  stale: { opacity: 0.6 },
  skeleton: { paddingHorizontal: tokens.space.inset, gap: tokens.space[6], paddingTop: tokens.space[4] },
  skeletonGroup: { gap: tokens.space[4] },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  skeletonLine: { marginTop: tokens.space[2] },
  footerWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  footer: {
    height: FOOTER_H,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[2],
    paddingHorizontal: tokens.space[4],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
