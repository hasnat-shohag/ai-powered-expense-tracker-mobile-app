import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { ChatBlock, Expense } from "@expense/shared";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import MessageCircle from "lucide-react-native/icons/message-circle";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import SquarePen from "lucide-react-native/icons/square-pen";
import { askChat } from "../../api/chat";
import { useAppConfig } from "../../api/appConfig";
import { earliestSpentAt, getExpenseById, spentMonths } from "../../db/expenses";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useReducedMotion } from "../../design/useReducedMotion";
import { periodLabel, type MonthKey, type Period } from "../../filters/period";
import { TAB_BAR_HEIGHT } from "../../navigation/FloatingTabBar";
import { useFlash } from "../../navigation/flash";
import type { TabParams } from "../../navigation/types";
import { useKeyboardVisible } from "../../navigation/useKeyboardVisible";
import { syncNow } from "../../sync/engine";
import { Button, Chip, EmptyState, IconButton, Surface, Text } from "../../ui";
import { PeriodSheet } from "../activity/PeriodSheet";
import { samePeriod } from "../activity/customRange";
import {
  buildRequest,
  CLAMP_CAPTION,
  describeChatError,
  MAX_INPUT,
  OFFLINE_ERROR,
  resolveAskRange,
  suggestionsFor,
  type ChatError,
  type ChatTurn,
} from "./askModel";
import { MessageBubble, TypingIndicator } from "./MessageBubble";
import { SuggestionChips } from "./SuggestionChips";

type Item =
  | { id: number; kind: "user"; content: string }
  | { id: number; kind: "assistant"; content: string; blocks: ChatBlock[] }
  | { id: number; kind: "divider"; label: string };

/** How long a send waits for a fresh sync before asking anyway (Ruling R20). */
const SYNC_WAIT_MS = 3000;
/** Show the character count once the question gets close to the cap. */
const COUNT_FROM = MAX_INPUT - 200;

/** Resolve with `p`'s value, or null after `ms`; never rejects. */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([p.catch(() => null), timeout]).finally(() => clearTimeout(timer));
}

const toTurns = (items: Item[]): ChatTurn[] =>
  items.flatMap((i) => (i.kind === "divider" ? [] : [{ role: i.kind, content: i.content }]));

/**
 * Ask: chat about your own spending over a chosen period. The server answers
 * from fixed, owner-scoped query tools. History lives in memory only and is
 * cleared when you leave the tab or tap New chat.
 */
export function AskScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const route = useRoute<RouteProp<TabParams, "Ask">>();
  const incoming = route.params?.period;
  const { features } = useAppConfig();
  const flash = useFlash();
  const reduced = useReducedMotion();
  const keyboardUp = useKeyboardVisible();

  const [period, setPeriodState] = useState<Period>(incoming ?? { kind: "thisMonth" });
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [months, setMonths] = useState<MonthKey[]>([]);
  const [earliest, setEarliest] = useState<string | null>(null);

  const itemsRef = useRef(items);
  const periodRef = useRef(period);
  useEffect(() => {
    itemsRef.current = items;
    periodRef.current = period;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** Guards double-taps: true from send until the answer or error lands. */
  const inflight = useRef(false);
  /** Bumped on clear so a late answer for an old conversation is dropped. */
  const epoch = useRef(0);
  const nextId = useRef(1);
  const scroll = useRef<ScrollView>(null);

  const loadLocal = useCallback(() => {
    earliestSpentAt().then((v) => mounted.current && setEarliest(v)).catch(() => {});
    spentMonths().then((v) => mounted.current && setMonths(v)).catch(() => {});
  }, []);

  const clearChat = useCallback(() => {
    epoch.current += 1;
    inflight.current = false;
    setItems([]);
    setError(null);
    setSending(false);
    setInput("");
  }, []);

  // Local data for the period sheet and the "All time" range on every focus.
  // Leaving the tab clears the conversation; a sheet or modal opened over it
  // (e.g. an expense from a reply) keeps it.
  useFocusEffect(
    useCallback(() => {
      loadLocal();
      return () => {
        const s = nav.getState();
        if (s && s.routes[s.index]?.name !== "Ask") clearChat();
      };
    }, [loadLocal, clearChat, nav]),
  );

  const changePeriod = useCallback((p: Period) => {
    if (samePeriod(p, periodRef.current)) return;
    setPeriodState(p);
    setItems((prev) => {
      if (prev.length === 0) return prev;
      const divider: Item = { id: nextId.current++, kind: "divider", label: `Range changed to ${periodLabel(p)}` };
      // Two changes in a row: keep only the latest divider.
      return prev[prev.length - 1]?.kind === "divider" ? [...prev.slice(0, -1), divider] : [...prev, divider];
    });
  }, []);

  // "Ask about this" from Insights passes its period.
  const appliedIncoming = useRef(incoming);
  useEffect(() => {
    if (!incoming || incoming === appliedIncoming.current) return;
    appliedIncoming.current = incoming;
    changePeriod(incoming);
  }, [incoming, changePeriod]);

  /** Ask the server with the conversation so far (its last item is the question). */
  const run = useCallback(async (thread: Item[]) => {
    if (inflight.current) return;
    inflight.current = true;
    const mine = epoch.current;
    const current = () => mine === epoch.current && mounted.current;
    setSending(true);
    setError(null);
    try {
      // Push local edits / pull cloud rows first, but never wait long for it.
      const sync = await within(syncNow(), SYNC_WAIT_MS);
      if (!current()) return;
      if (sync?.skipped === "offline") {
        setError(OFFLINE_ERROR);
        return;
      }
      const first = await earliestSpentAt().catch(() => null);
      if (!current()) return;
      setEarliest(first);
      const req = buildRequest(toTurns(thread), periodRef.current, new Date(), first);
      const res = await askChat({ messages: req.messages, range: req.range });
      if (!current()) return;
      setItems((prev) => [
        ...prev,
        { id: nextId.current++, kind: "assistant", content: res.reply, blocks: res.blocks },
      ]);
    } catch (err) {
      if (current()) setError(describeChatError(err));
    } finally {
      if (mine === epoch.current) {
        inflight.current = false;
        if (mounted.current) setSending(false);
      }
    }
  }, []);

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim().slice(0, MAX_INPUT);
      if (!text || inflight.current) return;
      const question: Item = { id: nextId.current++, kind: "user", content: text };
      const thread = [...itemsRef.current, question];
      itemsRef.current = thread;
      setItems(thread);
      setInput("");
      void run(thread);
    },
    [run],
  );

  const retry = useCallback(() => void run(itemsRef.current), [run]);

  const openExpense = useCallback(
    async (e: Expense) => {
      // The reply's row may not have synced to this phone yet: only open local rows.
      const local = await getExpenseById(e.id).catch(() => null);
      if (!mounted.current) return;
      if (local && !local.deletedAt) nav.navigate("Expense", { id: e.id });
      else flash("This expense has not synced to this phone yet.");
    },
    [nav, flash],
  );

  const range = useMemo(() => resolveAskRange(period, new Date(), earliest), [period, earliest]);
  const label = periodLabel(period);
  const bottom = keyboardUp ? tokens.space[2] : TAB_BAR_HEIGHT + insets.bottom;
  const canSend = input.trim().length > 0 && !sending;
  const empty = items.length === 0;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + tokens.space[4] }]}>
      <View style={styles.titleRow}>
        <Text variant="title" accessibilityRole="header" style={styles.flex}>
          Ask
        </Text>
        {features.ask ? (
          <IconButton icon={SquarePen} label="New chat" onPress={clearChat} disabled={empty && !error} />
        ) : null}
      </View>
      {features.ask ? (
        <View style={styles.periodRow}>
          <Chip
            icon={CalendarDays}
            label={label}
            onPress={() => setPeriodOpen(true)}
            style={styles.periodChip}
          />
          {range.clamped ? (
            <Text variant="caption" tone="muted">
              {CLAMP_CAPTION}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (!features.ask) {
    return (
      <View style={[styles.screen, { backgroundColor: c.bg }]}>
        {header}
        <View style={styles.content}>
          <EmptyState icon={MessageCircle} title="Ask is turned off" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      {header}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={[styles.content, styles.thread]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => {
            if (!empty) scroll.current?.scrollToEnd({ animated: !reduced });
          }}
        >
          {empty ? (
            <View style={styles.intro}>
              <Text variant="heading">Ask about your spending</Text>
              <Text variant="body" tone="muted">
                Answers use your expenses from {label}.
              </Text>
              <SuggestionChips suggestions={suggestionsFor(period)} onPick={send} disabled={sending} />
            </View>
          ) : (
            items.map((item) =>
              item.kind === "divider" ? (
                <View key={item.id} style={styles.divider} accessibilityRole="text">
                  <View style={[styles.rule, { backgroundColor: c.line }]} />
                  <Text variant="caption" tone="muted">
                    {item.label}
                  </Text>
                  <View style={[styles.rule, { backgroundColor: c.line }]} />
                </View>
              ) : item.kind === "user" ? (
                <MessageBubble key={item.id} role="user" content={item.content} />
              ) : (
                <MessageBubble
                  key={item.id}
                  role="assistant"
                  content={item.content}
                  blocks={item.blocks}
                  onPressExpense={(e) => void openExpense(e)}
                />
              ),
            )
          )}
          {sending ? <TypingIndicator /> : null}
          {error ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Text variant="body" tone={error.kind === "offline" ? "muted" : "negative"}>
                {error.message}
              </Text>
              {error.retryable ? (
                <Button label="Retry" icon={RotateCcw} variant="secondary" onPress={retry} />
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.composerWrap, { paddingBottom: bottom }]}>
          <Surface raised radius="lg" padded={false} style={styles.composer}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask about your spending"
              placeholderTextColor={c.textMuted}
              multiline
              maxLength={MAX_INPUT}
              selectionColor={c.text}
              accessibilityLabel="Ask about your spending"
              style={[styles.input, { color: c.text, fontFamily: fontFamily["400"] }]}
            />
            <View style={styles.sendCol}>
              {input.length >= COUNT_FROM ? (
                <Text variant="caption" tone="muted" tabular>
                  {input.length}/{MAX_INPUT}
                </Text>
              ) : null}
              <IconButton
                icon={ArrowUp}
                label="Send question"
                variant="accent"
                onPress={() => send(input)}
                disabled={!canSend}
              />
            </View>
          </Surface>
        </View>
      </KeyboardAvoidingView>

      <PeriodSheet
        open={periodOpen}
        value={period}
        onChange={changePeriod}
        onClose={() => setPeriodOpen(false)}
        monthsWithData={months}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { gap: tokens.space[3], paddingHorizontal: tokens.space.inset, paddingBottom: tokens.space[3] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  periodRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: tokens.space[3] },
  periodChip: { minHeight: 44 },
  content: { paddingHorizontal: tokens.space.inset },
  thread: { gap: tokens.space[4], paddingTop: tokens.space[2], paddingBottom: tokens.space[4] },
  intro: { gap: tokens.space[3], paddingTop: tokens.space[4] },
  divider: { flexDirection: "row", alignItems: "center", gap: tokens.space[2] },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  error: { gap: tokens.space[2], alignItems: "flex-start" },
  composerWrap: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2] },
  composer: { flexDirection: "row", alignItems: "flex-end", padding: tokens.space[1] },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 132,
    paddingHorizontal: tokens.space[3],
    paddingTop: tokens.space[3],
    paddingBottom: tokens.space[3],
    fontSize: tokens.type.body.fontSize,
    lineHeight: tokens.type.body.lineHeight,
    textAlignVertical: "top",
  },
  sendCol: { alignItems: "center", gap: tokens.space[1] },
});
