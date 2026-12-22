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
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tokens } from "../design/tokens";
import { Toast } from "../ui";
import { TAB_BAR_HEIGHT } from "./FloatingTabBar";

const FLASH_MS = 2600;

type Flash = (message: string) => void;
const FlashContext = createContext<Flash>(() => {});

/**
 * Show a short app-level toast that outlives the screen that raised it, e.g.
 * "Saved 3 expenses" after Review closes back to Home.
 */
export const useFlash = () => useContext(FlashContext);

/** Hosts the app-level toast above the tab bar. Wrap the navigator with it. */
export function FlashProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback<Flash>((m) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(m);
    timer.current = setTimeout(() => {
      timer.current = null;
      setMessage(null);
    }, FLASH_MS);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => flash, [flash]);
  return (
    <FlashContext.Provider value={value}>
      <View style={styles.flex}>
        {children}
        <Toast message={message} bottom={TAB_BAR_HEIGHT + insets.bottom + tokens.space[2]} />
      </View>
    </FlashContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
