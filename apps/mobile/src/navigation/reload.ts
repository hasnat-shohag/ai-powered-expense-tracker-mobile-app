import { createContext, useContext } from "react";

/** Bumped by the signed-in shell after a local wipe so mounted screens refetch. */
export const ReloadContext = createContext(0);
export const useReloadToken = () => useContext(ReloadContext);
