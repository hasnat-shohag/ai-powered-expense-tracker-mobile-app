import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useUser } from "@clerk/clerk-expo";
import type { Expense } from "@expense/shared";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Wallet from "lucide-react-native/icons/wallet";
import { searchExpenses, summarize } from "../../db/expenses";
import { categoryColor } from "../../design/categoryColor";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { DEFAULT_FILTERS, type FilterState } from "../../filters/filters";
import {
  comparableWindow,
  comparedWithLabel,
  currentMonthKey,
  periodLabel,
  previousMonth,
  type MonthKey,
  type Period,
} from "../../filters/period";
import { useReloadToken } from "../../navigation/reload";
import { TAB_BAR_HEIGHT } from "../../navigation/FloatingTabBar";
import { requestSync, startNetworkSyncTrigger, syncNow } from "../../sync/engine";
import { Amount, Button, EmptyState, IconButton, Skeleton, Surface, Text } from "../../ui";
import { CategoryBars } from "./CategoryBars";
import { RecentList } from "./RecentList";
import { SpendHero } from "./SpendHero";
import { SmsBanner } from "../sms/SmsBanner";
import { categoryLabel } from "../shared/spend";
import {
  avgPerDay,
  buildHomeModel,
  elapsedDays,
  greetingFor,
  sparkPeriod,
  type HomeModel,
} from "./homeModel";

const RECENT_LIMIT = 5;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type HomeData = {
  month: MonthKey;
  model: HomeModel;
  /** The baseline is the same elapsed days of the previous month, not all of it. */
  partialCompare: boolean;
  currency: string;
  count: number;
  recent: Expense[];
};

const filtersFor = (period: Period): FilterState => ({ ...DEFAULT_FILTERS, period });
const monthPeriod = (m: MonthKey): Period => ({ kind: "month", year: m.year, month: m.month });
const sameMonth = (a: MonthKey, b: MonthKey) => a.year === b.year && a.month === b.month;

function nextMonth(m: MonthKey): MonthKey {
  return m.month === 12 ? { year: m.year + 1, month: 1 } : { year: m.year, month: m.month + 1 };
}

async function loadHome(month: MonthKey): Promise<HomeData> {
  const period = monthPeriod(month);
  const spark = sparkPeriod(month);
  // Month-to-date compares with the same elapsed days of the previous month.
  const compare = comparableWindow(period, new Date());
  const [current, previous, sparkSummary, recent] = await Promise.all([
    summarize(filtersFor(period)),
    summarize(filtersFor(compare?.period ?? monthPeriod(previousMonth(month)))),
    summarize(filtersFor(spark.period)),
    searchExpenses(filtersFor(period), RECENT_LIMIT),
  ]);
  return {
    month,
    model: buildHomeModel(current, previous, { summary: sparkSummary, endDay: spark.endDay }),
    partialCompare: compare?.partial ?? false,
    currency: current.currency,
    count: current.count,
    recent,
  };
}

/** Owns the Home fetch: first load shows a Skeleton, refetches keep data on screen. */
function useHomeData(month: MonthKey) {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const d = await loadHome(month);
      if (id !== seq.current) return; // a newer request won
      setData(d);
      setError(false);
    } catch {
      if (id === seq.current) setError(true);
    }
  }, [month.year, month.month]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadRef = useRef(load);
  loadRef.current = load;

  // Initial load + every refocus (returning from capture/review/edit).
  useFocusEffect(
    useCallback(() => {
      void loadRef.current();
    }, []),
  );

  // Month changes (the focus effect already covered the first mount).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    void load();
  }, [load]);

  // Shell reload (e.g. after a local wipe).
  const reloadToken = useReloadToken();
  const lastToken = useRef(reloadToken);
  useEffect(() => {
    if (reloadToken === lastToken.current) return;
    lastToken.current = reloadToken;
    void loadRef.current();
  }, [reloadToken]);

  // Background sync: once on mount and on network regain.
  useEffect(() => {
    void syncNow()
      .then((r) => {
        if (r.pulled > 0) void loadRef.current();
      })
      .catch(() => {});
    return startNetworkSyncTrigger();
  }, []);

  return { data, error, load };
}

function HomeSkeleton() {
  return (
    <View style={styles.sections}>
      <Skeleton height={232} radius="lg" />
      <View style={styles.bento}>
        <Skeleton height={104} radius="lg" style={styles.flex} />
        <Skeleton height={104} radius="lg" style={styles.flex} />
      </View>
      <Skeleton height={180} radius="lg" />
    </View>
  );
}

export function HomeScreen() {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const { user } = useUser();

  const today = currentMonthKey();
  const [month, setMonth] = useState<MonthKey>(today);
  const { data, error, load } = useHomeData(month);
  const [refreshing, setRefreshing] = useState(false);

  const atCurrent = sameMonth(month, today);
  const period = monthPeriod(month);
  const monthName = MONTH_LONG[month.month - 1]!;
  const firstName = user?.firstName?.trim();
  const greeting = firstName ? `${greetingFor()}, ${firstName}` : greetingFor();

  // While a newly picked month loads, the previous one stays on screen dimmed
  // (no Skeleton flash); every label inside is derived from the data's month.
  const shown = data;
  const stale = !!data && !sameMonth(data.month, month);
  const shownName = shown ? MONTH_LONG[shown.month.month - 1]! : monthName;
  const shownIsCurrent = shown ? sameMonth(shown.month, today) : atCurrent;
  const prevShort = shown
    ? comparedWithLabel(MONTH_SHORT[previousMonth(shown.month).month - 1]!, shown.partialCompare)
    : "";
  const avg = useMemo(
    () => (shown ? avgPerDay(shown.model.total, shown.month) : 0),
    [shown],
  );

  const days = shown ? elapsedDays(shown.month) : 0;
  const daysNote = `${shownIsCurrent ? "" : "over "}${days} ${days === 1 ? "day" : "days"}${shownIsCurrent ? " so far" : ""}`;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      requestSync(0);
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const openCapture = () => nav.navigate("Capture");
  const openInsights = () => nav.navigate("Insights", { filters: { period } });
  const openActivity = () =>
    nav.navigate("Tabs", { screen: "Activity", params: { filters: { period } } });

  let body: ReactNode;
  if (!shown && error) {
    body = (
      <View style={styles.error}>
        <Text variant="body" tone="negative">
          Could not load {shownName}.
        </Text>
        <Button label="Try again" variant="secondary" onPress={() => void load()} />
      </View>
    );
  } else if (!shown) {
    body = <HomeSkeleton />;
  } else if (shown.count === 0) {
    body = (
      <EmptyState
        icon={Wallet}
        title={`No spending in ${shownName} yet`}
        body={shownIsCurrent ? "Add an expense by text, voice or photo." : undefined}
        action={
          shownIsCurrent ? { label: "Add expense", onPress: openCapture, variant: "primary" } : undefined
        }
      />
    );
  } else {
    const top = shown.model.topCategories[0];
    body = (
      <View style={styles.sections}>
        {error ? (
          <Text variant="caption" tone="negative">
            Could not refresh. Showing the last loaded data.
          </Text>
        ) : null}
        <SpendHero
          total={shown.model.total}
          currency={shown.currency}
          deltaPct={shown.model.deltaPct}
          previousLabel={prevShort}
          spark={shown.model.dailySpark}
          onPress={openInsights}
        />
        <View style={styles.bento}>
          <Surface radius="lg" padded={tokens.space[4]} style={[styles.flex, styles.tile]}>
            <Text variant="label" tone="muted">
              Top category
            </Text>
            {top ? (
              <>
                <View style={styles.topRow}>
                  <View
                    style={[styles.dot, { backgroundColor: categoryColor(top.key, mode).fg }]}
                  />
                  <Text variant="heading" numberOfLines={1} style={styles.flex}>
                    {categoryLabel(top.key)}
                  </Text>
                </View>
                <Amount value={top.total} currency={shown.currency} variant="body" tone="muted" />
              </>
            ) : null}
          </Surface>
          <Surface radius="lg" padded={tokens.space[4]} style={[styles.flex, styles.tile]}>
            <Text variant="label" tone="muted">
              Avg per day
            </Text>
            <Amount
              value={Math.round(avg)}
              currency={shown.currency}
              variant="title"
              numberOfLines={1}
              adjustsFontSizeToFit
            />
            <Text variant="caption" tone="muted">
              {daysNote}
            </Text>
          </Surface>
        </View>
        <CategoryBars categories={shown.model.topCategories} currency={shown.currency} />
        <RecentList
          expenses={shown.recent}
          onPressExpense={(e) => nav.navigate("Expense", { id: e.id })}
          onSeeAll={openActivity}
        />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + tokens.space[4],
            paddingBottom: TAB_BAR_HEIGHT + insets.bottom + tokens.space[4],
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.textMuted}
            colors={[c.text]}
            progressBackgroundColor={c.surfaceRaised}
          />
        }
      >
        <View style={styles.header}>
          <Text variant="body" tone="muted" numberOfLines={1}>
            {greeting}
          </Text>
          <View style={styles.switcher}>
            <Text
              variant="title"
              accessibilityRole="header"
              accessibilityLabel={periodLabel(period)}
              style={styles.monthLabel}
              numberOfLines={1}
            >
              {monthName} {month.year}
            </Text>
            <IconButton
              icon={ChevronLeft}
              label="Previous month"
              variant="filled"
              onPress={() => setMonth((m) => previousMonth(m))}
            />
            <IconButton
              icon={ChevronRight}
              label="Next month"
              variant="filled"
              disabled={atCurrent}
              onPress={() => setMonth((m) => (sameMonth(m, today) ? m : nextMonth(m)))}
            />
          </View>
        </View>
        <SmsBanner />
        <View style={stale ? styles.stale : null}>{body}</View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: tokens.space.inset, gap: tokens.space[5] },
  header: { gap: tokens.space[1] },
  switcher: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  monthLabel: { flex: 1 },
  sections: { gap: tokens.space[4] },
  bento: { flexDirection: "row", gap: tokens.space[3] },
  flex: { flex: 1 },
  tile: { gap: tokens.space[2], minHeight: 104 },
  topRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stale: { opacity: 0.5 },
  error: { gap: tokens.space[3], paddingVertical: tokens.space[6] },
});
