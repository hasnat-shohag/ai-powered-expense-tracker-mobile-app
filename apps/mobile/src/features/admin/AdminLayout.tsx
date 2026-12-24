import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import ShieldOff from "lucide-react-native/icons/shield-off";
import { adminError } from "../../api/admin";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, EmptyState, Skeleton, Surface, Text } from "../../ui";
import { ScreenHeader } from "../profile/ScreenHeader";
import type { AdminError, TestResult } from "./adminModel";

// ---------------------------------------------------------------------------
// Last test result, in memory for the session (shown on Admin home).
// ---------------------------------------------------------------------------

export type LastTest = { purpose: string; result: TestResult; at: number };
let lastTest: LastTest | null = null;
export const getLastTest = () => lastTest;
/** A key or model change makes the last result say nothing about the current setup. */
export function clearLastTest(): void {
  lastTest = null;
}
export function setLastTest(purpose: string, result: TestResult): void {
  lastTest = { purpose, result, at: Date.now() };
}

// ---------------------------------------------------------------------------
// Loading a resource
// ---------------------------------------------------------------------------

export type Load<T> =
  | { kind: "loading" }
  | { kind: "error"; error: AdminError }
  | { kind: "ready"; data: T };

/**
 * Fetch on mount (skeleton), optionally refetch silently on every later focus.
 * A failed silent refresh keeps the data on screen.
 */
export function useAdminResource<T>(fetcher: () => Promise<T>, opts: { refetchOnFocus?: boolean } = {}) {
  const [state, setState] = useState<Load<T>>({ kind: "loading" });
  const seq = useRef(0);
  const alive = useRef(true);
  const ready = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    async (silent: boolean) => {
      const id = ++seq.current;
      if (!silent) setState({ kind: "loading" });
      try {
        const data = await fetcher();
        if (!alive.current || id !== seq.current) return;
        ready.current = true;
        setState({ kind: "ready", data });
      } catch (err) {
        if (!alive.current || id !== seq.current) return;
        const error = adminError(err);
        setState((prev) => (silent && prev.kind === "ready" && !error.forbidden ? prev : { kind: "error", error }));
      }
    },
    [fetcher],
  );

  const refetchOnFocus = opts.refetchOnFocus ?? false;
  useFocusEffect(
    useCallback(() => {
      if (!ready.current) void load(false);
      else if (refetchOnFocus) void load(true);
    }, [load, refetchOnFocus]),
  );

  const setData = useCallback((data: T) => setState({ kind: "ready", data }), []);
  return {
    state,
    reload: useCallback(() => load(false), [load]),
    refresh: useCallback(() => load(true), [load]),
    setData,
  };
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/** Admin stack screen: back header, scrolling body, optional pinned footer. */
export function AdminScreen({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScreenHeader title={title} onBack={() => nav.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.body,
            { paddingBottom: (footer ? tokens.space[6] : insets.bottom + tokens.space[8]) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={[
              styles.footer,
              { paddingBottom: insets.bottom + tokens.space[3], borderTopColor: c.line, backgroundColor: c.bg },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Labelled group: small muted header over a hairline card. */
export function Section({
  title,
  caption,
  children,
  padded = false,
}: {
  title: string;
  caption?: string;
  children: ReactNode;
  /** Pad the card on all sides (forms); default pads only left/right (row lists). */
  padded?: boolean;
}) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        {title}
      </Text>
      <Surface radius="lg" padded={padded ? tokens.space[4] : 0} style={padded ? styles.form : styles.group}>
        {children}
      </Surface>
      {caption ? (
        <Text variant="caption" tone="muted">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

/** Small pill label (plan, Active). `accent` fills with the accent color. */
export function Badge({ label, accent = false }: { label: string; accent?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        styles.badge,
        accent
          ? { backgroundColor: c.accent, borderColor: c.accent }
          : { backgroundColor: c.surfaceRaised, borderColor: c.line },
      ]}
    >
      <Text variant="caption" weight="600" color={accent ? c.onAccent : c.textMuted}>
        {label}
      </Text>
    </View>
  );
}

/** Skeleton blocks for a first load. */
export function LoadingBlocks({ heights = [96, 180] }: { heights?: number[] }) {
  return (
    <View style={styles.blocks}>
      {heights.map((h, i) => (
        <Skeleton key={i} height={h} radius="lg" />
      ))}
    </View>
  );
}

/** Forbidden → calm empty state; otherwise the message with Retry. */
export function ErrorBlock({ error, onRetry }: { error: AdminError; onRetry: () => void }) {
  const nav = useNavigation();
  if (error.forbidden) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You don't have admin access."
        body="Ask an admin to add your account."
        action={{ label: "Go back", onPress: () => nav.goBack() }}
      />
    );
  }
  return <InlineError message={error.message} onRetry={onRetry} />;
}

export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <Text variant="body" tone="negative">
        {message}
      </Text>
      {onRetry ? <Button label="Retry" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { paddingHorizontal: tokens.space.inset, paddingTop: tokens.space[2], gap: tokens.space[6] },
  footer: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  section: { gap: tokens.space[2] },
  group: { paddingHorizontal: tokens.space[4] },
  form: { gap: tokens.space[4] },
  badge: {
    paddingVertical: 2,
    paddingHorizontal: tokens.space[2],
    borderRadius: tokens.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  blocks: { gap: tokens.space[4] },
  error: { gap: tokens.space[3] },
});
