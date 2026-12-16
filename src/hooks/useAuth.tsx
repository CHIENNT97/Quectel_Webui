import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, apiPost, CGI, UNAUTHORIZED_EVENT } from "../lib/api";
import type { AuthCheckResponse, LoginResponse } from "../types/api";

interface AuthContextValue {
  authenticated: boolean;
  checking: boolean;
  setupRequired: boolean;
  rateLimited: boolean;
  retryAfter: number;
  attemptsRemaining: number | null;
  checkAuth: () => Promise<boolean>;
  login: (password: string) => Promise<LoginResponse>;
  setup: (password: string, confirm: string, enforceStrong: boolean) => Promise<LoginResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function clearSessionCookie() {
  document.cookie = "qm_logged_in=; Path=/; Max-Age=0; SameSite=Lax";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);

  const checkAuth = useCallback(async (): Promise<boolean> => {
    try {
      const data = await apiFetch<AuthCheckResponse>(CGI.authCheck, {
        skipAuthRedirect: true,
        timeoutMs: 8000,
      });
      setAuthenticated(Boolean(data.authenticated));
      setSetupRequired(Boolean(data.setup_required));
      setRateLimited(Boolean(data.rate_limited));
      setRetryAfter(data.retry_after ?? 0);
      setAttemptsRemaining(
        typeof data.attempts_remaining === "number" ? data.attempts_remaining : null,
      );
      return Boolean(data.authenticated);
    } catch {
      setAuthenticated(false);
      return false;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const onUnauthorized = () => {
      setAuthenticated(false);
      clearSessionCookie();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(async (password: string): Promise<LoginResponse> => {
    const resp = await apiPost<LoginResponse>(
      CGI.authLogin,
      { password },
      { skipAuthRedirect: true, timeoutMs: 12000 },
    );
    if (resp.success) {
      setAuthenticated(true);
      setRateLimited(false);
      setRetryAfter(0);
      setAttemptsRemaining(null);
    } else {
      if (resp.error === "rate_limited") {
        setRateLimited(true);
        setRetryAfter(resp.retry_after ?? 60);
      }
      if (typeof resp.attempts_remaining === "number") {
        setAttemptsRemaining(resp.attempts_remaining);
      }
      if (resp.error === "setup_required") {
        setSetupRequired(true);
      }
    }
    return resp;
  }, []);

  const setup = useCallback(
    async (password: string, confirm: string, enforceStrong: boolean): Promise<LoginResponse> => {
      const resp = await apiPost<LoginResponse>(
        CGI.authLogin,
        { password, confirm, enforce_strong: enforceStrong },
        { skipAuthRedirect: true, timeoutMs: 12000 },
      );
      if (resp.success) {
        setAuthenticated(true);
        setSetupRequired(false);
        setRateLimited(false);
        setRetryAfter(0);
        setAttemptsRemaining(null);
      }
      return resp;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiPost(CGI.authLogout, undefined, { skipAuthRedirect: true, timeoutMs: 6000 });
    } catch {
      /* ignore */
    }
    clearSessionCookie();
    setAuthenticated(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        authenticated,
        checking,
        setupRequired,
        rateLimited,
        retryAfter,
        attemptsRemaining,
        checkAuth,
        login,
        setup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
