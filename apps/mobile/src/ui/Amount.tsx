import { useEffect, useRef, useState } from "react";
import { formatAmount } from "../lib/amount";
import { useReducedMotion } from "../design/useReducedMotion";
import { Text, type TextProps } from "./Text";

export type AmountProps = Omit<TextProps, "children" | "tabular"> & {
  value: number;
  /** ISO code. Default `BDT` (৳). */
  currency?: string;
  /** Animate from the previous value on change. Off under reduce motion. */
  countUp?: boolean;
  /** Count-up duration in ms. Default 600. */
  durationMs?: number;
};

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Tracks `target`, easing towards it on change when `enabled`. */
function useCountUp(target: number, enabled: boolean, durationMs: number): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (!enabled) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / durationMs);
      const v = start + (target - start) * easeOut(p);
      from.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled, durationMs]);

  return shown;
}

/**
 * A money value in tabular figures. The accessible label is always the final
 * formatted value, never an intermediate count-up frame.
 */
export function Amount({
  value,
  currency = "BDT",
  countUp = false,
  durationMs = 600,
  variant = "title",
  accessibilityLabel,
  ...rest
}: AmountProps) {
  const reduced = useReducedMotion();
  const shown = useCountUp(value, countUp && !reduced, durationMs);
  const finalText = formatAmount(value, currency);
  return (
    <Text
      {...rest}
      variant={variant}
      tabular
      accessibilityLabel={accessibilityLabel ?? finalText}
    >
      {shown === value ? finalText : formatAmount(shown, currency)}
    </Text>
  );
}
