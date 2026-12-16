import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type RoutePath =
  | "/"
  | "/login"
  | "/dashboard"
  | "/settings"
  | "/more"
  // Legacy routes automatically mapped cleanly
  | "/bands"
  | "/scanner"
  | "/cellular"
  | "/sms"
  | "/network"
  | "/tools";

const VALID_ROUTES = new Set<RoutePath>([
  "/",
  "/login",
  "/dashboard",
  "/settings",
  "/more",
  "/bands",
  "/scanner",
  "/cellular",
  "/sms",
  "/network",
  "/tools",
]);

function parseHash(): RoutePath {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const clean = (raw.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  if (VALID_ROUTES.has(clean as RoutePath)) return clean as RoutePath;
  return "/";
}

interface RouterContextValue {
  route: RoutePath;
  navigate: (path: RoutePath, replace?: boolean) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<RoutePath>(parseHash);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback((path: RoutePath, replace = false) => {
    const target = `#${path}`;
    if (window.location.hash === target) {
      setRoute(path);
      return;
    }
    if (replace) {
      window.location.replace(target);
    } else {
      window.location.hash = target;
    }
    setRoute(path);
  }, []);

  return (
    <RouterContext.Provider value={{ route, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error("useRouter must be used inside RouterProvider");
  return ctx;
}
