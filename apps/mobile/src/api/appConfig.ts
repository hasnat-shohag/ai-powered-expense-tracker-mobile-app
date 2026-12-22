import { useEffect, useState } from "react";
import type { AppSettings, MeResponse } from "@expense/shared";
import { getMe } from "./client";

/**
 * The admin-managed, non-secret app config every user reads from `/api/me`:
 * canonical categories (listed first in pickers) and feature switches. It is
 * global, not per-user, so it stays valid across sign-out. Cached in memory
 * for the session; offline or before the first load, the defaults apply
 * (every feature on, no canonical categories).
 */
export type AppConfig = Pick<MeResponse, "categories" | "features">;

export const DEFAULT_APP_CONFIG: AppConfig = {
  categories: [],
  features: { voice: true, receipts: true, ask: true },
};

let cached: AppConfig | null = null;
let inflight: Promise<AppConfig> | null = null;
const listeners = new Set<(c: AppConfig) => void>();

function publish(next: AppConfig): void {
  cached = next;
  for (const l of listeners) l(next);
}

/** Record the config from any `/me` response (useMe calls this on load). */
export function rememberAppConfig(me: Pick<MeResponse, "categories" | "features">): void {
  publish({ categories: [...me.categories], features: { ...me.features } });
}

/** Record the config right after an admin saves settings, so it shows at once. */
export function rememberAppConfigFromSettings(s: AppSettings): void {
  publish({ categories: [...s.categories], features: { ...s.features } });
}

/** Cached config, else one `/me` fetch. Never throws: failure → defaults (not cached). */
export function loadAppConfig(): Promise<AppConfig> {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = getMe()
      .then((me) => {
        rememberAppConfig(me);
        return cached ?? DEFAULT_APP_CONFIG;
      })
      .catch(() => DEFAULT_APP_CONFIG)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** The current app config; re-renders when it changes. */
export function useAppConfig(): AppConfig {
  const [config, setConfig] = useState<AppConfig>(cached ?? DEFAULT_APP_CONFIG);
  useEffect(() => {
    let alive = true;
    const l = (c: AppConfig) => {
      if (alive) setConfig(c);
    };
    listeners.add(l);
    void loadAppConfig().then(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return config;
}
