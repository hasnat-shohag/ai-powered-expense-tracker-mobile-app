import { useCallback, useEffect, useRef, useState } from "react";
import type { MeResponse } from "@expense/shared";
import { rememberAppConfig } from "../../api/appConfig";
import { ApiError, getMe } from "../../api/client";
import { accountErrorCopy } from "./profileModel";

export type MeState = {
  me: MeResponse | null;
  /** `me.isAdmin` from `/api/me`; false until loaded (and on older servers, via the schema default). */
  isAdmin: boolean;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

/** User-facing message for a failed account request. */
export function accountErrorMessage(err: unknown): string {
  // AuthError is an ApiError with status 401.
  return accountErrorCopy(err instanceof ApiError ? err.status : null);
}

/**
 * Fetches `GET /api/me` (network only; the profile lives server-side). `isAdmin`
 * is typed by the shared schema, defaulting to false for older servers. Keeps
 * the last good value on a failed reload.
 */
export function useMe(): MeState {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const seq = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const parsed = await getMe();
      rememberAppConfig(parsed);
      if (!alive.current || id !== seq.current) return;
      setMe(parsed);
      setIsAdmin(parsed.isAdmin);
      setError(null);
    } catch (err) {
      if (alive.current && id === seq.current) setError(accountErrorMessage(err));
    } finally {
      if (alive.current && id === seq.current) setLoading(false);
    }
  }, []);

  return { me, isAdmin, loading, error, reload };
}
