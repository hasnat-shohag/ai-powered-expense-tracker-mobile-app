import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type Theme as NavTheme,
} from "@react-navigation/native";
import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  useAuth,
} from "@clerk/clerk-expo";
import { useAppFonts } from "./src/design/fonts";
import { ThemeProvider, useTheme } from "./src/design/theme";
import { SignInScreen } from "./src/features/auth/SignInScreen";
import { CLERK_PUBLISHABLE_KEY } from "./src/config";
import { tokenCache } from "./src/auth/clerk";
import { setTokenGetter } from "./src/auth/session";
import { reconcileActiveUser } from "./src/auth/wipe";
import { requestSync } from "./src/sync/engine";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { ReloadBumpContext, ReloadContext } from "./src/navigation/reload";
import { FlashProvider } from "./src/navigation/flash";

/**
 * Root: theme + gesture/safe-area providers, then Clerk. Shows a blank splash
 * until fonts AND the stored theme are ready (no first-frame theme flash).
 */
export function App() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <ThemeProvider>
        <SafeAreaProvider>
          <Root />
        </SafeAreaProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { c, mode, ready } = useTheme();
  const [fontsLoaded, fontError] = useAppFonts();

  if (!ready || (!fontsLoaded && !fontError)) {
    return <View style={[styles.flex, { backgroundColor: c.bg }]} />;
  }

  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      tokenCache={tokenCache}
    >
      <AuthBridge />
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <SignedIn>
        <AppShell />
      </SignedIn>
      <SignedOut>
        <SignInScreen />
      </SignedOut>
    </ClerkProvider>
  );
}

/** Feeds Clerk's hook-based token to the non-component API layer. */
function AuthBridge() {
  const { getToken } = useAuth();
  useEffect(() => {
    setTokenGetter(() => getToken());
    return () => setTokenGetter(null);
  }, [getToken]);
  return null;
}

/**
 * The signed-in app. On the active user resolving, reconcile local data (wipe
 * on account switch) and kick a sync; a wipe bumps the reload token so mounted
 * screens refresh.
 */
function AppShell() {
  const { userId } = useAuth();
  const { c, mode } = useTheme();
  const [reloadToken, setReloadToken] = useState(0);
  const bumpReload = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!userId) return;
    void reconcileActiveUser(userId).then((wiped) => {
      if (wiped) setReloadToken((n) => n + 1);
      requestSync(0);
    });
  }, [userId]);

  const navTheme = useMemo<NavTheme>(() => {
    const base = mode === "dark" ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: mode === "dark",
      colors: {
        ...base.colors,
        primary: c.accent,
        background: c.bg,
        card: c.surface,
        text: c.text,
        border: c.line,
        notification: c.negative,
      },
    };
  }, [c, mode]);

  return (
    <ReloadContext.Provider value={reloadToken}>
      <ReloadBumpContext.Provider value={bumpReload}>
        <BottomSheetModalProvider>
          <FlashProvider>
            <NavigationContainer theme={navTheme}>
              <RootNavigator />
            </NavigationContainer>
          </FlashProvider>
        </BottomSheetModalProvider>
      </ReloadBumpContext.Provider>
    </ReloadContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
