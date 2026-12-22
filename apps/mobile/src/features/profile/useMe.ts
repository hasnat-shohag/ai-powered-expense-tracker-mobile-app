import { useCallback, useEffect, useRef, useState } from "react";
import { meResponseSchema, type MeResponse } from "@expense/shared";
import { AuthError, getMeRaw } from "../../api/client";
import { readIsAdmin } from "./profileModel";

export type MeState = {
  me: MeResponse | null;
  /** From `/api/me`; false until loaded, and false on servers that don't send it. */
  isAdmin: boolean;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

/** User-facing message for a failed account request. */
export function accountErrorMessage(err: unknown): string {
  if (err instanceof AuthError) return "Session rejected. Sign out and back in.";
  return err instanceof Error ? err.message : "Something went wrong.";
}

/**
 * Fetches `GET /api/me` (network only; the profile lives server-side). `isAdmin`
 * is read leniently from the raw body so this works before and after the
 * server starts sending it (Task 5.1 makes it typed). Keeps the last good
 * value on a failed reload.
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
      const raw = await getMeRaw();
      const parsed = meResponseSchema.parse(raw);
      if (!alive.current || id !== seq.current) return;
      setMe(parsed);
      setIsAdmin(readIsAdmin(raw));
      setError(null);
    } catch (err) {
      if (alive.current && id === seq.current) setError(accountErrorMessage(err));
    } finally {
      if (alive.current && id === seq.current) setLoading(false);
    }
  }, []);

  return { me, isAdmin, loading, error, reload };
}
