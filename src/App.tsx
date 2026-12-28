import React, { useEffect, useState } from "react";
import { ThemeProvider } from "./lib/theme";
import { I18nProvider } from "./lib/i18n";
import { RouterProvider, useRouter, type RoutePath } from "./lib/router";
import { ToastProvider } from "./lib/toast";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { ModemStatusProvider } from "./hooks/useModemStatus";
import { AppShell } from "./components/AppShell";
import { PublicOverviewPage } from "./pages/PublicOverviewPage";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { BandsTowerPage } from "./pages/BandsTowerPage";
import { CellularPage } from "./pages/CellularPage";
import { SmsPage } from "./pages/SmsPage";
import { MorePage, type MoreTab } from "./pages/MorePage";
import { BrandMark } from "./components/ui";
import { TechBackground5G } from "./components/TechBackground5G";

type TopTab = "dashboard" | "bands" | "cellular" | "sms" | "more";

function routeToTab(route: RoutePath): TopTab {
  if (route === "/bands") return "bands";
  if (route === "/cellular" || route === "/settings") return "cellular";
  if (route === "/sms") return "sms";
  if (route === "/more" || route === "/scanner" || route === "/network" || route === "/tools") {
    return "more";
  }
  return "dashboard";
}

function routeToMoreTab(route: RoutePath): MoreTab {
  if (route === "/scanner") return "scanner";
  if (route === "/tools") return "tools";
  return "network";
}

function RouteSwitch() {
  const { route, navigate } = useRouter();
  const { authenticated, checking } = useAuth();

  const isPublic = route === "/" || route === "/login";
  const activeTab = routeToTab(route);

  // Keep-Alive: mount each tab lazily on first visit, then keep mounted in DOM
  // so switching back & forth is 0ms instant with zero re-fetch / skeleton flash!
  const [visited, setVisited] = useState<Record<TopTab, boolean>>({
    dashboard: false,
    bands: false,
    cellular: false,
    sms: false,
    more: false,
  });

  useEffect(() => {
    if (!authenticated) {
      setVisited({
        dashboard: false,
        bands: false,
        cellular: false,
        sms: false,
        more: false,
      });
      return;
    }
    if (!isPublic) {
      setVisited((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    }
  }, [authenticated, isPublic, activeTab]);

  useEffect(() => {
    if (!checking && !authenticated && !isPublic) {
      navigate("/login", true);
    }
  }, [checking, authenticated, isPublic, navigate]);

  if (route === "/") return <PublicOverviewPage />;
  if (route === "/login") return <LoginPage />;

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <BrandMark size={44} />
        <div className="text-xs text-[var(--text-muted)] font-mono-num">QManager 5G...</div>
      </div>
    );
  }

  if (!authenticated) return <LoginPage />;

  return (
    <AppShell>
      <div className={activeTab === "dashboard" ? "" : "hidden"}>
        {(visited.dashboard || activeTab === "dashboard") && <DashboardPage />}
      </div>
      <div className={activeTab === "bands" ? "" : "hidden"}>
        {(visited.bands || activeTab === "bands") && <BandsTowerPage />}
      </div>
      <div className={activeTab === "cellular" ? "" : "hidden"}>
        {(visited.cellular || activeTab === "cellular") && <CellularPage />}
      </div>
      <div className={activeTab === "sms" ? "" : "hidden"}>
        {(visited.sms || activeTab === "sms") && <SmsPage />}
      </div>
      <div className={activeTab === "more" ? "" : "hidden"}>
        {(visited.more || activeTab === "more") && (
          <MorePage initialTab={routeToMoreTab(route)} />
        )}
      </div>
    </AppShell>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <ModemStatusProvider>
                <TechBackground5G />
                <div className="relative z-10">
                  <RouteSwitch />
                </div>
              </ModemStatusProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
