import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { apiFetch, CGI } from "../lib/api";
import { clearCache } from "../lib/cache";
import { useRouter } from "../lib/router";
import type { ModemStatus } from "../types/api";
import { useAuth } from "./useAuth";

interface ModemStatusContextValue {
  status: ModemStatus | null;
  isLoading: boolean;
  error: string | null;
  paused: boolean;
  lastUpdated: number | null;
  setPaused: (v: boolean) => void;
  refresh: () => Promise<void>;
}

const ModemStatusContext = createContext<ModemStatusContextValue | null>(null);

const DASHBOARD_POLL_MS = 4000;
const BACKGROUND_POLL_MS = 20000;

export function ModemStatusProvider({ children }: { children: React.ReactNode }) {
  const { authenticated } = useAuth();
  const { route } = useRouter();
  const [status, setStatus] = useState<ModemStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const isDashboard = route === "/dashboard";

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!authenticated || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const data = await apiFetch<ModemStatus>(CGI.fetchData, { timeoutMs: 12000 });
      if (!mountedRef.current) return;
      setStatus(data);
      setError(null);
      setLastUpdated(Date.now());
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to fetch modem status");
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setIsLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) {
      setStatus(null);
      setIsLoading(true);
      setError(null);
      clearCache();
      return;
    }

    if (paused) return;

    // Only immediately fetch on mount / returning to dashboard if data is absent or stale
    const pollDelay = isDashboard ? DASHBOARD_POLL_MS : BACKGROUND_POLL_MS;
    if (!status || (isDashboard && Date.now() - (lastUpdated ?? 0) > DASHBOARD_POLL_MS)) {
      void refresh();
    }

    let timer: number | null = null;
    let cancelled = false;

    const schedule = () => {
      if (cancelled || document.hidden) return;
      timer = window.setTimeout(async () => {
        if (cancelled || document.hidden) return;
        await refresh();
        schedule();
      }, pollDelay);
    };

    const onVisibility = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (!document.hidden && !cancelled) {
        void refresh().then(schedule);
      }
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Intentionally omit `status`/`lastUpdated` so poll loop doesn't reset every tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, paused, isDashboard, refresh]);

  return (
    <ModemStatusContext.Provider
      value={{ status, isLoading, error, paused, lastUpdated, setPaused, refresh }}
    >
      {children}
    </ModemStatusContext.Provider>
  );
}

export function useModemStatus() {
  const ctx = useContext(ModemStatusContext);
  if (!ctx) throw new Error("useModemStatus must be used inside ModemStatusProvider");
  return ctx;
}
