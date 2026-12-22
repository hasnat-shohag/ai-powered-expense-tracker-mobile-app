import { useCallback, useEffect, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import { pendingCount } from "../db/pending";
import { useReloadToken } from "./reload";

/**
 * Captures waiting to be parsed, for the badge on the + tab. Re-read whenever
 * the calling screen regains focus (e.g. back from Capture or Review) and on a
 * shell reload. Errors leave the last value in place.
 */
export function usePendingCount(): number {
  const nav = useNavigation();
  const reload = useReloadToken();
  const [n, setN] = useState(0);

  const refresh = useCallback(() => {
    pendingCount()
      .then(setN)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    return nav.addListener("focus", refresh);
  }, [nav, refresh, reload]);

  return n;
}
