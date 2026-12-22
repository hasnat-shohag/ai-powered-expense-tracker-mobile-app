import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * Live "reduce motion" flag from the OS accessibility setting. Starts false,
 * resolves on mount, and follows changes while mounted. Every animated
 * primitive checks this and renders its end state instead of animating.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduced(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (v) =>
      setReduced(v),
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
