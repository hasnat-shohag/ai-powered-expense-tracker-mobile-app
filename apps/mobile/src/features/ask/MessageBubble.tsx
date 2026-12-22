import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { ChatBlock, Expense } from "@expense/shared";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useReducedMotion } from "../../design/useReducedMotion";
import { Text } from "../../ui";
import { BlockView } from "./BlockView";

export type MessageBubbleProps =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      blocks: ChatBlock[];
      onPressExpense: (e: Expense) => void;
    };

/** Bars carry no currency: borrow the reply's first metric currency, else BDT. */
function replyCurrency(blocks: ChatBlock[]): string {
  for (const b of blocks) if (b.type === "metric" && b.currency.trim()) return b.currency;
  return "BDT";
}

/**
 * One chat message. The user's question sits right in a quiet raised bubble;
 * the assistant's reply is plain text on the left, followed by its blocks.
 */
export function MessageBubble(props: MessageBubbleProps) {
  const { c } = useTheme();

  if (props.role === "user") {
    return (
      <View style={styles.userRow}>
        <View style={[styles.userBubble, { backgroundColor: c.surfaceRaised, borderColor: c.line }]}>
          <Text variant="body" selectable>
            {props.content}
          </Text>
        </View>
      </View>
    );
  }

  const currency = replyCurrency(props.blocks);
  return (
    <View style={styles.assistant}>
      {props.content.trim() ? (
        <Text variant="body" selectable>
          {props.content}
        </Text>
      ) : null}
      {props.blocks.map((b, i) => (
        <BlockView key={i} block={b} currency={currency} onPressExpense={props.onPressExpense} />
      ))}
    </View>
  );
}

function Dot({ phase, reduced }: { phase: SharedValue<number>; reduced: boolean }) {
  const { c } = useTheme();
  const style = useAnimatedStyle(() => ({ opacity: reduced ? 0.6 : 0.3 + 0.7 * phase.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: c.textMuted }, style]} />;
}

const DOT_MS = 420;

/** Three quiet dots while an answer is on its way. Static under reduce motion. */
export function TypingIndicator() {
  const reduced = useReducedMotion();
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const d = useSharedValue(0);

  useEffect(() => {
    const values = [a, b, d];
    if (reduced) {
      for (const v of values) {
        cancelAnimation(v);
        v.value = 0;
      }
      return;
    }
    values.forEach((v, i) => {
      v.value = 0;
      v.value = withDelay(
        i * 140,
        withRepeat(
          withSequence(
            withTiming(1, { duration: DOT_MS, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: DOT_MS, easing: Easing.in(Easing.quad) }),
          ),
          -1,
          false,
        ),
      );
    });
    return () => values.forEach((v) => cancelAnimation(v));
  }, [reduced, a, b, d]);

  return (
    <View
      style={styles.typing}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Working on an answer"
      accessibilityLiveRegion="polite"
    >
      <Dot phase={a} reduced={reduced} />
      <Dot phase={b} reduced={reduced} />
      <Dot phase={d} reduced={reduced} />
    </View>
  );
}

const styles = StyleSheet.create({
  userRow: { flexDirection: "row", justifyContent: "flex-end", paddingLeft: tokens.space[10] },
  userBubble: {
    flexShrink: 1,
    paddingHorizontal: tokens.space[4],
    paddingVertical: tokens.space[3],
    borderRadius: tokens.radius.md,
    borderBottomRightRadius: tokens.space[1],
    borderWidth: StyleSheet.hairlineWidth,
  },
  assistant: { gap: tokens.space[3], paddingRight: tokens.space[4] },
  typing: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[1] + 2,
    minHeight: 44,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
