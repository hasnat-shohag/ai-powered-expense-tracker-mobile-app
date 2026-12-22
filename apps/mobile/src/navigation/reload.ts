import { createContext, useContext } from "react";

/**
 * Bumped by the signed-in shell after a local wipe, or by a screen after a
 * write the rest of the app should see (e.g. saving a reviewed draft), so
 * mounted screens refetch.
 */
export const ReloadContext = createContext(0);
export const useReloadToken = () => useContext(ReloadContext);

/** Bumps the shell's reload token. No-op outside the signed-in shell. */
export const ReloadBumpContext = createContext<() => void>(() => {});
export const useBumpReload = () => useContext(ReloadBumpContext);
