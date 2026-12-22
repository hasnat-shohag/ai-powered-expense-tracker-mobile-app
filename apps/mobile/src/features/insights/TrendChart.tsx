import { useState } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { formatAmount } from "../../lib/amount";
import { Surface, Text } from "../../ui";
import { bucketLabel, shortDate, type Bucket, type TrendBucket } from "./insightsModel";

const CHART_H = 140;
const MIN_BAR_H = 2;
const LABEL_W = 72;

export type TrendChartProps = {
  buckets: TrendBucket[];
  bucket: Bucket;
  currency: string;
};

function maxIndex(buckets: TrendBucket[]): number | null {
  let best: number | null = null;
  buckets.forEach((b, i) => {
    if (b.total > 0 && (best === null || b.total > buckets[best]!.total)) best = i;
  });
  return best;
}

/**
 * Vertical bars for daily (or weekly) totals. The highest bar, or the one the
 * user taps or drags onto, is filled; its value shows in the caption above.
 * Screen readers get a summary and can step through bars with swipe up/down.
 */
export function TrendChart({ buckets, bucket, currency }: TrendChartProps) {
  const { c, mode } = useTheme();
  const [w, setW] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const n = buckets.length;
  const max = Math.max(0, ...buckets.map((b) => b.total));
  const top = maxIndex(buckets);
  const selected = picked !== null && picked < n ? picked : top;

  // Lime on white is too faint for a mark, so light mode highlights in ink.
  const highlight = mode === "dark" ? c.accent : c.text;
  const unit = bucket === "week" ? "week" : "day";

  const slot = n > 0 ? w / n : 0;
  const gap = slot > 10 ? Math.min(6, slot * 0.3) : slot * 0.2;
  const barW = Math.max(1, slot - gap);

  const pick = (e: GestureResponderEvent) => {
    if (slot <= 0) return;
    const i = Math.floor(e.nativeEvent.locationX / slot);
    setPicked(Math.max(0, Math.min(n - 1, i)));
  };

  const sel = selected !== null ? buckets[selected] : undefined;
  const caption = sel
    ? {
        title: selected === top && picked === null ? `Highest ${unit}` : bucketLabel(sel, bucket),
        detail:
          selected === top && picked === null
            ? `${bucketLabel(sel, bucket)} · ${formatAmount(sel.total, currency)}`
            : formatAmount(sel.total, currency),
      }
    : { title: bucket === "week" ? "Weekly" : "Daily", detail: "No spending yet" };

  const topBucket = top !== null ? buckets[top] : undefined;
  const summary = topBucket
    ? `${bucket === "week" ? "Weekly" : "Daily"} spending chart, ${n} bars. Highest ${unit}: ${bucketLabel(topBucket, bucket)}, ${formatAmount(topBucket.total, currency)}`
    : "Spending chart, no spending";

  const step = (dir: 1 | -1) => {
    if (n === 0) return;
    const from = selected ?? (dir === 1 ? -1 : n);
    setPicked(Math.max(0, Math.min(n - 1, from + dir)));
  };

  const labelIdx = n === 0 ? [] : n === 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <Surface radius="lg" padded={tokens.space[5]} style={styles.card}>
      <View style={styles.caption}>
        <Text variant="label" tone="muted" numberOfLines={1}>
          {caption.title}
        </Text>
        <Text variant="heading" tabular numberOfLines={1}>
          {caption.detail}
        </Text>
      </View>

      <View
        style={styles.plot}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={summary}
        accessibilityValue={sel ? { text: `${bucketLabel(sel, bucket)}, ${formatAmount(sel.total, currency)}` } : undefined}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
      >
        {w > 0 && n > 0 ? (
          // Touches land on the plot View so locationX is relative to it, not to a bar.
          <View pointerEvents="none">
            <Svg width={w} height={CHART_H}>
              <Line x1={0} x2={w} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke={c.line} strokeWidth={1} />
              {buckets.map((b, i) => {
                const h = max > 0 && b.total > 0 ? Math.max(MIN_BAR_H, (b.total / max) * (CHART_H - 4)) : 0;
                if (h === 0) return null;
                const on = i === selected;
                return (
                  <Rect
                    key={b.day}
                    x={i * slot + gap / 2}
                    y={CHART_H - h}
                    width={barW}
                    height={h}
                    rx={Math.min(3, barW / 2)}
                    fill={on ? highlight : c.textMuted}
                    fillOpacity={on ? 1 : 0.35}
                  />
                );
              })}
            </Svg>
          </View>
        ) : null}
      </View>

      <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {w > 0
          ? labelIdx.map((i, k) => {
              const center = i * slot + slot / 2;
              const last = k === labelIdx.length - 1 && labelIdx.length > 1;
              const first = k === 0;
              const left = first ? 0 : last ? w - LABEL_W : Math.max(0, Math.min(w - LABEL_W, center - LABEL_W / 2));
              return (
                <Text
                  key={i}
                  variant="caption"
                  tone="muted"
                  numberOfLines={1}
                  align={first ? "left" : last ? "right" : "center"}
                  style={[styles.tick, { left }]}
                >
                  {shortDate(buckets[i]!.day)}
                </Text>
              );
            })
          : null}
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { gap: tokens.space[3] },
  caption: { gap: tokens.space[1] },
  plot: { height: CHART_H },
  axis: { height: 16 },
  tick: { position: "absolute", top: 0, width: LABEL_W },
});
