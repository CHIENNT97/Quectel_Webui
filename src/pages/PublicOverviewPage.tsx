import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Clock, Lock, Radio, RefreshCw, Thermometer, Wifi, WifiOff } from "lucide-react";
import { apiFetch, CGI } from "../lib/api";
import { useI18n, type I18nKey } from "../lib/i18n";
import { useRouter } from "../lib/router";
import { useAuth } from "../hooks/useAuth";
import {
  cleanCarrierName,
  formatUptime,
  getSignalQuality,
  normalizeMetric,
  qualityColorClass,
  RSRP_THRESHOLDS,
  type SignalQuality,
} from "../lib/rf";
import type { PublicOverviewResponse } from "../types/api";
import { Badge, BrandMark, Button, Card, Skeleton, ThemeControls } from "../components/ui";

function SignalBarsGraphic({ quality }: { quality: SignalQuality }) {
  const filled =
    quality === "excellent"
      ? 5
      : quality === "good"
        ? 4
        : quality === "fair"
          ? 3
          : quality === "poor"
            ? 2
            : quality === "bad"
              ? 1
              : 0;
  const c = qualityColorClass(quality);
  const heights = [10, 15, 21, 27, 34];

  return (
    <div className="flex items-end gap-1.5 h-9" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={h}
          style={{ height: `${h}px` }}
          className={`w-2 rounded-full transition-colors ${
            i < filled ? c.bar : "bg-[var(--border-subtle)]"
          }`}
        />
      ))}
    </div>
  );
}

export function PublicOverviewPage() {
  const { t, lang } = useI18n();
  const { navigate } = useRouter();
  const { authenticated, setupRequired } = useAuth();

  const [data, setData] = useState<PublicOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const ov = await apiFetch<PublicOverviewResponse>(CGI.publicOverview, {
        skipAuthRedirect: true,
        timeoutMs: 8000,
      });
      setData(ov);
    } catch {
      setData({ state: "unavailable" });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const id = window.setInterval(() => {
      if (!document.hidden) void load(true);
    }, 6000);
    return () => window.clearInterval(id);
  }, [load]);

  const rsrp = normalizeMetric(data?.signal?.rsrp, "rsrp");
  const qRsrp = getSignalQuality(rsrp, RSRP_THRESHOLDS);
  const qColor = qualityColorClass(qRsrp);
  const online = data?.state === "ok" && data?.modem_reachable !== false;
  const bands = data?.network?.bands ?? [];
  const carrier = cleanCarrierName(data?.network?.carrier) || "—";
  const bandSummary =
    bands.length > 0 ? bands.map((b) => b.band).join(" + ") : "—";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimal Header */}
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} />
          <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
            Quectel 5G
          </span>
        </div>
        <ThemeControls compact />
      </header>

      {/* Single Clean Centered Card */}
      <main className="flex-1 flex items-center justify-center px-4 pb-12 pt-4">
        <Card className="qm-fade w-full max-w-xl p-6 sm:p-8 space-y-6">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-2/3" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            </div>
          ) : data?.state === "unavailable" ? (
            <div className="py-8 text-center space-y-4">
              <WifiOff className="w-10 h-10 text-rose-400 mx-auto" />
              <p className="text-sm text-[var(--text-secondary)]">{t("pub.unavailable")}</p>
              <Button variant="secondary" onClick={() => void load(true)}>
                <RefreshCw className="w-4 h-4" />
                {t("app.refresh")}
              </Button>
            </div>
          ) : (
            <>
              {/* Hero Header */}
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge tone={online ? "success" : "danger"}>
                      {online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                      {online ? t("pub.online") : t("pub.noInternet")}
                    </Badge>
                    {data?.network?.type && (
                      <Badge tone="accent">{data.network.type}</Badge>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {carrier}
                  </h1>
                </div>
                <div className="flex flex-col items-end shrink-0">
                  <SignalBarsGraphic quality={qRsrp} />
                  <span className={`text-xs font-semibold mt-1.5 ${qColor.text}`}>
                    {t(`sig.${qRsrp}` as I18nKey)}
                  </span>
                </div>
              </div>

              {/* 4 Big Clean Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-4">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Radio className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                    {lang === "vi" ? "Cường độ sóng" : "Signal"}
                  </div>
                  <div className="mt-2 font-mono-num text-xl font-bold text-[var(--text-primary)]">
                    {rsrp !== null ? `${rsrp} dBm` : "—"}
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-4">
                  <div className="text-xs text-[var(--text-muted)]">
                    {lang === "vi" ? "Băng tần" : "Bands"}
                  </div>
                  <div className="mt-2 font-mono-num text-xl font-bold text-[var(--accent)] dark:text-[var(--accent-bright)] truncate">
                    {bandSummary}
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-4">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Thermometer className="w-3.5 h-3.5 text-amber-400" />
                    {t("pub.temp")}
                  </div>
                  <div className="mt-2 font-mono-num text-xl font-bold text-[var(--text-primary)]">
                    {data?.temperature !== null && data?.temperature !== undefined
                      ? `${Math.round(data.temperature)}°C`
                      : "—"}
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-4">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    {t("pub.uptime")}
                  </div>
                  <div className="mt-2 font-mono-num text-xl font-bold text-[var(--text-primary)] truncate">
                    {formatUptime(data?.uptime_seconds, lang)}
                  </div>
                </div>
              </div>

              {/* Active Bands Detail Pills */}
              {bands.length > 0 && (
                <div className="space-y-2">
                  {bands.map((b, i) => {
                    const isNr = /^n/i.test(b.band) || b.technology === "NR";
                    return (
                      <div
                        key={`${b.band}-${i}`}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-mono-num font-bold ${
                              isNr
                                ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-400"
                                : "bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                            }`}
                          >
                            {b.band}
                          </span>
                          {b.bandwidth_mhz ? (
                            <span className="font-mono-num text-[var(--text-secondary)]">
                              {b.bandwidth_mhz} MHz
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-3 font-mono-num text-[var(--text-secondary)]">
                          {b.pci !== undefined && b.pci !== null && <span>PCI {b.pci}</span>}
                          {b.rsrp !== undefined && b.rsrp !== null && (
                            <span className="font-semibold text-[var(--text-primary)]">
                              {b.rsrp} dBm
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Primary CTA */}
              <div className="flex items-center gap-2.5 pt-1">
                <Button
                  size="lg"
                  className="flex-1 h-12 text-sm"
                  onClick={() => navigate(authenticated ? "/dashboard" : "/login")}
                >
                  {authenticated ? (
                    <>
                      {t("pub.goDashboard")}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : setupRequired ? (
                    <>
                      <Lock className="w-4 h-4" />
                      {lang === "vi" ? "Thiết lập mật khẩu lần đầu" : "Set Up Admin Password"}
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      {t("pub.loginCta")}
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  className="h-12 px-4"
                  onClick={() => void load(true)}
                  disabled={refreshing}
                  aria-label={t("app.refresh")}
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
                </Button>
              </div>
            </>
          )}
        </Card>
      </main>
    </div>
  );
}
