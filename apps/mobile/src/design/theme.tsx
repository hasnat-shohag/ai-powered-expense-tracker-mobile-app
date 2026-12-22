import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme } from "react-native";
import { getMeta, setMeta } from "../db/meta";
import { tokens, type ColorSet, type Mode } from "./tokens";

export type ThemeOverride = "system" | "dark" | "light";
const META_KEY = "theme";

type Theme = {
  c: ColorSet;
  mode: Mode;
  override: ThemeOverride;
  setOverride(m: ThemeOverride): void;
  /** True once the stored override has been read (or failed to read). */
  ready: boolean;
};

const ThemeContext = createContext<Theme | null>(null);

function parse(v: string | null): ThemeOverride {
  return v === "dark" || v === "light" ? v : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [override, setOverrideState] = useState<ThemeOverride>("system");
  const [ready, setReady] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    let alive = true;
    getMeta(META_KEY)
      .then((v) => {
        // A setOverride that ran before the load finished wins.
        if (alive && !touched.current) setOverrideState(parse(v));
      })
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const setOverride = useCallback((m: ThemeOverride) => {
    touched.current = true;
    setOverrideState(m);
    setMeta(META_KEY, m).catch(() => {});
  }, []);

  const mode: Mode =
    override === "system" ? (system === "light" ? "light" : "dark") : override;

  const value = useMemo<Theme>(
    () => ({ c: tokens.color[mode], mode, override, setOverride, ready }),
    [mode, override, setOverride, ready],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error("useTheme must be used inside ThemeProvider");
  return t;
}
