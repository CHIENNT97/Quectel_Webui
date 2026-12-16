import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  Layers,
  Power,
  Radio,
  RefreshCw,
  Server,
  Thermometer,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useModemStatus } from "../hooks/useModemStatus";
import { useI18n, type I18nKey } from "../lib/i18n";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { useToast } from "../lib/toast";
import {
  calcLteDistanceKm,
  calcNrDistanceKm,
  cleanCarrierName,
  formatBytes,
  formatDistance,
  formatLatency,
  formatRelativeTime,
  formatUptime,
  getSignalQuality,
  maskSecret,
  normalizeMetric,
  qualityColorClass,
  RSRP_THRESHOLDS,
  RSRQ_THRESHOLDS,
  signalPercent,
  SINR_THRESHOLDS,
  type SignalQuality,
} from "../lib/rf";
import type { NetworkEvent, SignalHistoryEntry } from "../types/api";
import { Badge, Button, Card, Modal, SignalBar, Skeleton } from "../components/ui";
import { LatencySparkline, SignalHistoryChart } from "../components/SignalChart";

function SignalBars({ quality }: { quality: SignalQuality }) {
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
  const heights = [12, 18, 24, 31, 38];
  return (
    <div className="flex items-end gap-1.5 h-10" aria-hidden="true">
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

export function DashboardPage() {
  const { t, lang } = useI18n();
  const { status, isLoading, error, refresh } = useModemStatus();
  const toast = useToast();

  // Secondary analytics (History chart, Device Identity, Recent Events) tucked in accordion
  const [showMore, setShowMore] = useState(false);
  const [history, setHistory] = useState<SignalHistoryEntry[]>([]);
  const [events, setEvents] = useState<NetworkEvent[]>([]);
  const [chartMetric, setChartMetric] = useState<"rsrp" | "sinr">("rsrp");
  const [showSecrets, setShowSecrets] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"reconnect" | "reboot" | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAux = useCallback(async () => {
    try {
      const [h, ev] = await Promise.allSettled([
        apiFetch<SignalHistoryEntry[]>(CGI.signalHistory, { timeoutMs: 10000 }),
        apiFetch<NetworkEvent[]>(CGI.events, { timeoutMs: 10000 }),
      ]);
      if (h.status === "fulfilled" && Array.isArray(h.value)) setHistory(h.value);
      if (ev.status === "fulfilled" && Array.isArray(ev.value)) {
        setEvents([...ev.value].reverse().slice(0, 10));
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!showMore) return;
    void loadAux();
    const id = window.setInterval(() => {
      if (!document.hidden) void loadAux();
    }, 10000);
    return () => window.clearInterval(id);
  }, [showMore, loadAux]);

  const runPowerAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      if (confirmAction === "reconnect") {
        const res = await apiPost<{ success: boolean; detail?: string; error?: string }>(
          CGI.reboot,
          { action: "reconnect" },
          { timeoutMs: 25000 },
        );
        if (!res.success) throw new Error(res.detail || res.error || "Reconnect failed");
        toast.success(t("dlg.reconnectOk"));
        void refresh();
      } else {
        await apiPost(CGI.reboot, undefined, { timeoutMs: 12000 });
        toast.warning(t("dlg.rebootSent"));
      }
      setConfirmAction(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setActionBusy(false);
    }
  };

  if (isLoading && !status) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  const net = status?.network;
  const lte = status?.lte;
  const nr = status?.nr;
  const dev = status?.device;
  const conn = status?.connectivity;
  const dataUsed = status?.data_used;

  const carrier = cleanCarrierName(net?.carrier) || "—";
  const online = Boolean(status?.modem_reachable && conn?.internet_available !== false);
  const ratLabel =
    net?.type === "5G-SA"
      ? "5G SA"
      : net?.type === "5G-NSA"
        ? "5G NSA"
        : net?.type === "LTE"
          ? "4G LTE"
          : t("app.unknown");

  const lteConnected = lte?.state === "connected" || Boolean(lte?.band);
  const nrConnected = nr?.state === "connected" || Boolean(nr?.band);

  const lteRsrp = normalizeMetric(lte?.rsrp, "rsrp");
  const lteRsrq = normalizeMetric(lte?.rsrq, "rsrq");
  const lteSinr = normalizeMetric(lte?.sinr, "sinr");
  const nrRsrp = normalizeMetric(nr?.rsrp, "rsrp");
  const nrRsrq = normalizeMetric(nr?.rsrq, "rsrq");
  const nrSinr = normalizeMetric(nr?.sinr, "sinr");

  const primaryRsrp = nrRsrp ?? lteRsrp;
  const primarySinr = nrSinr ?? lteSinr;
  const primaryQuality = getSignalQuality(primaryRsrp, RSRP_THRESHOLDS);
  const primaryColors = qualityColorClass(primaryQuality);

  const carriers = net?.carrier_components ?? [];
  const totalBw =
    net?.total_bandwidth_mhz ||
    carriers.reduce((sum, c) => sum + (c.bandwidth_mhz || 0), 0);

  const rxBytes = dataUsed?.accumulated_rx_bytes ?? 0;
  const txBytes = dataUsed?.accumulated_tx_bytes ?? 0;

  const tempVal = dev?.temperature ?? null;
  const tempTone =
    tempVal === null
      ? "text-[var(--text-primary)]"
      : tempVal >= 72
        ? "text-rose-500 dark:text-rose-400"
        : tempVal >= 58
          ? "text-amber-600 dark:text-amber-400"
          : "text-emerald-600 dark:text-emerald-400";

  const ramPct =
    dev && dev.memory_total_mb > 0
      ? Math.round((dev.memory_used_mb / dev.memory_total_mb) * 100)
      : 0;

  return (
    <div className="qm-fade space-y-4">
      {error && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. HERO STATUS CARD */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge tone={online ? "success" : "danger"}>
                {online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {online ? t("pub.online") : t("pub.noInternet")}
              </Badge>
              <Badge tone={net?.type?.startsWith("5G") ? "accent" : "info"}>
                {ratLabel}
              </Badge>
              <span className="text-xs text-[var(--text-muted)]">SIM {net?.sim_slot ?? 1}</span>
              {dev?.uptime_seconds !== undefined && (
                <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                  · <Clock className="w-3 h-3" /> {formatUptime(dev.uptime_seconds, lang)}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] truncate">
              {carrier}
            </h1>

            {/* Active Bands Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {carriers.length > 0 ? (
                carriers.map((c, i) => {
                  const isNr = c.technology === "NR";
                  return (
                    <span
                      key={`${c.band}-${i}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono-num font-semibold border ${
                        isNr
                          ? "bg-[var(--accent-soft)] text-[var(--accent)] dark:text-[var(--accent-bright)] border-[var(--accent-ring)]"
                          : "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25"
                      }`}
                    >
                      {c.band}
                      {c.bandwidth_mhz > 0 && (
                        <span className="opacity-75 font-normal">{c.bandwidth_mhz} MHz</span>
                      )}
                    </span>
                  );
                })
              ) : (
                <>
                  {lte?.band && <Badge tone="info">{lte.band}</Badge>}
                  {nr?.band && <Badge tone="accent">{nr.band}</Badge>}
                </>
              )}
              {totalBw > 0 && (
                <span className="text-xs font-mono-num text-[var(--text-muted)] pl-1">
                  = {totalBw} MHz
                </span>
              )}
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-subtle)]">
            <div className="flex items-center gap-3">
              <div className="text-left sm:text-right">
                <div className={`text-sm font-bold ${primaryColors.text}`}>
                  {t(`sig.${primaryQuality}` as I18nKey)}
                </div>
                <div className="font-mono-num text-xs text-[var(--text-muted)]">
                  {primaryRsrp !== null ? `${primaryRsrp} dBm` : "—"}
                </div>
              </div>
              <SignalBars quality={primaryQuality} />
            </div>

            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t("app.refresh")}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setConfirmAction("reconnect")}
              >
                <Radio className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{lang === "vi" ? "Đổi sóng" : "Reconnect"}</span>
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmAction("reboot")}
                title={t("nav.reboot")}
              >
                <Power className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* 2. FOUR CLEAN METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{lang === "vi" ? "Cường độ sóng" : "Signal"}</span>
            <Radio className="w-4 h-4 text-[var(--accent)] dark:text-[var(--accent-bright)]" />
          </div>
          <div>
            <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
              {primaryRsrp !== null ? primaryRsrp : "—"}
              <span className="text-xs font-normal text-[var(--text-muted)] ml-1">dBm</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${primaryColors.bar}`}
                style={{ width: `${signalPercent(primaryRsrp, RSRP_THRESHOLDS)}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[var(--text-muted)]">
              SINR {primarySinr !== null ? `${primarySinr} dB` : "—"}
            </div>
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{lang === "vi" ? "Độ trễ (Ping)" : "Ping"}</span>
            <Activity className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          </div>
          <div>
            <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
              {conn?.latency_ms !== null && conn?.latency_ms !== undefined
                ? Math.round(conn.latency_ms)
                : "—"}
              <span className="text-xs font-normal text-[var(--text-muted)] ml-1">ms</span>
            </div>
            <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-mono-num">
              Jitter {conn?.jitter_ms !== null && conn?.jitter_ms !== undefined ? `${conn.jitter_ms.toFixed(1)}ms` : "—"} ·{" "}
              {conn?.packet_loss_pct !== null && conn?.packet_loss_pct !== undefined
                ? `${conn.packet_loss_pct.toFixed(0)}%`
                : "0%"}
            </div>
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("dash.temp")}</span>
            <Thermometer className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <div>
            <div className={`font-mono-num text-2xl font-bold ${tempTone}`}>
              {tempVal !== null ? `${Math.round(tempVal)}°C` : "—"}
            </div>
            <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-mono-num">
              CPU {dev ? `${Math.round(dev.cpu_usage)}%` : "—"} · RAM {ramPct}%
            </div>
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("dash.dataUsage")}</span>
            <HardDrive className="w-4 h-4 text-sky-500 dark:text-sky-400" />
          </div>
          <div>
            <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)] truncate">
              {formatBytes(rxBytes + txBytes)}
            </div>
            <div className="mt-1.5 flex items-center gap-2.5 text-[11px] font-mono-num text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                <ArrowDownToLine className="w-3 h-3" />
                {formatBytes(rxBytes)}
              </span>
              <span className="inline-flex items-center gap-0.5 text-cyan-700 dark:text-cyan-400">
                <ArrowUpFromLine className="w-3 h-3" />
                {formatBytes(txBytes)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* 3. SERVING CELLS (4G LTE & 5G NR) — Visible right away, clean & scannable */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 4G LTE */}
        <Card className="p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("dash.lteCell")}
              </h2>
              <div className="font-mono-num text-xs text-[var(--text-muted)]">
                {lteConnected
                  ? `PCI ${lte?.pci ?? "—"} · EARFCN ${lte?.earfcn ?? "—"} · ${formatDistance(calcLteDistanceKm(lte?.ta))}`
                  : t("dash.disconnected")}
              </div>
            </div>
            <Badge tone={lteConnected ? "info" : "neutral"}>{lte?.band || "—"}</Badge>
          </div>

          <div className="space-y-2.5">
            <SignalBar
              label="RSRP"
              value={lteRsrp}
              unit="dBm"
              percent={signalPercent(lteRsrp, RSRP_THRESHOLDS)}
              quality={getSignalQuality(lteRsrp, RSRP_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(lteRsrp, RSRP_THRESHOLDS)}` as I18nKey)}
            />
            <SignalBar
              label="RSRQ"
              value={lteRsrq}
              unit="dB"
              percent={signalPercent(lteRsrq, RSRQ_THRESHOLDS)}
              quality={getSignalQuality(lteRsrq, RSRQ_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(lteRsrq, RSRQ_THRESHOLDS)}` as I18nKey)}
            />
            <SignalBar
              label="SINR"
              value={lteSinr}
              unit="dB"
              percent={signalPercent(lteSinr, SINR_THRESHOLDS)}
              quality={getSignalQuality(lteSinr, SINR_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(lteSinr, SINR_THRESHOLDS)}` as I18nKey)}
            />
          </div>

          {status?.signal_per_antenna?.lte_rsrp &&
            status.signal_per_antenna.lte_rsrp.some((v) => normalizeMetric(v, "rsrp") !== null) && (
              <div className="grid grid-cols-4 gap-1.5 pt-2.5 border-t border-[var(--border-subtle)]">
                {status.signal_per_antenna.lte_rsrp.slice(0, 4).map((val, idx) => {
                  const n = normalizeMetric(val, "rsrp");
                  return (
                    <div
                      key={idx}
                      className="rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-center font-mono-num text-[11px]"
                    >
                      <span className="text-[var(--text-muted)] mr-1">A{idx}</span>
                      <span className="text-[var(--text-primary)] font-semibold">
                        {n !== null ? n : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
        </Card>

        {/* 5G NR */}
        <Card className="p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("dash.nrCell")}
              </h2>
              <div className="font-mono-num text-xs text-[var(--text-muted)]">
                {nrConnected
                  ? `PCI ${nr?.pci ?? "—"} · ARFCN ${nr?.arfcn ?? "—"}${nr?.scs ? ` · ${nr.scs} kHz` : ""}`
                  : t("dash.disconnected")}
              </div>
            </div>
            <Badge tone={nrConnected ? "accent" : "neutral"}>{nr?.band || "—"}</Badge>
          </div>

          <div className="space-y-2.5">
            <SignalBar
              label="RSRP"
              value={nrRsrp}
              unit="dBm"
              percent={signalPercent(nrRsrp, RSRP_THRESHOLDS)}
              quality={getSignalQuality(nrRsrp, RSRP_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(nrRsrp, RSRP_THRESHOLDS)}` as I18nKey)}
            />
            <SignalBar
              label="RSRQ"
              value={nrRsrq}
              unit="dB"
              percent={signalPercent(nrRsrq, RSRQ_THRESHOLDS)}
              quality={getSignalQuality(nrRsrq, RSRQ_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(nrRsrq, RSRQ_THRESHOLDS)}` as I18nKey)}
            />
            <SignalBar
              label="SINR"
              value={nrSinr}
              unit="dB"
              percent={signalPercent(nrSinr, SINR_THRESHOLDS)}
              quality={getSignalQuality(nrSinr, SINR_THRESHOLDS)}
              qualityText={t(`sig.${getSignalQuality(nrSinr, SINR_THRESHOLDS)}` as I18nKey)}
            />
          </div>

          {status?.signal_per_antenna?.nr_rsrp &&
            status.signal_per_antenna.nr_rsrp.some((v) => normalizeMetric(v, "rsrp") !== null) && (
              <div className="grid grid-cols-4 gap-1.5 pt-2.5 border-t border-[var(--border-subtle)]">
                {status.signal_per_antenna.nr_rsrp.slice(0, 4).map((val, idx) => {
                  const n = normalizeMetric(val, "rsrp");
                  return (
                    <div
                      key={idx}
                      className="rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-center font-mono-num text-[11px]"
                    >
                      <span className="text-[var(--text-muted)] mr-1">A{idx}</span>
                      <span className="text-[var(--text-primary)] font-semibold">
                        {n !== null ? n : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
        </Card>
      </div>

      {/* 4. CARRIER AGGREGATION + CONNECTION QUALITY STRIP */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--accent)] dark:text-[var(--accent-bright)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("dash.caTitle")}
              </h2>
            </div>
            {totalBw > 0 && (
              <Badge tone="accent">
                {totalBw} MHz ({carriers.length} CC)
              </Badge>
            )}
          </div>

          {carriers.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-3">{t("dash.caEmpty")}</div>
          ) : (
            <>
              {totalBw > 0 && (
                <div className="flex h-2.5 w-full rounded-full overflow-hidden gap-0.5 bg-[var(--bg-subtle)]">
                  {carriers.map((c, i) => {
                    const pct = Math.max(8, ((c.bandwidth_mhz || 5) / totalBw) * 100);
                    const cls =
                      c.technology === "NR"
                        ? i % 2 === 0
                          ? "bg-cyan-400"
                          : "bg-teal-400"
                        : c.type === "PCC"
                          ? "bg-indigo-500"
                          : "bg-sky-400";
                    return (
                      <div
                        key={`${c.band}-${i}`}
                        style={{ width: `${pct}%` }}
                        title={`${c.type} ${c.band} (${c.bandwidth_mhz} MHz)`}
                        className={`h-full ${cls}`}
                      />
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {carriers.map((c, idx) => {
                  const cRsrp = normalizeMetric(c.rsrp, "rsrp");
                  const cSinr = normalizeMetric(c.sinr, "sinr");
                  const isNr = c.technology === "NR";
                  return (
                    <div
                      key={`${c.band}-${c.pci}-${idx}`}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-mono-num font-bold ${
                              isNr
                                ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-400"
                                : "bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                            }`}
                          >
                            {c.band}
                          </span>
                          <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                            {c.type}
                          </span>
                          <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                            {c.bandwidth_mhz} MHz
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                          PCI {c.pci ?? "—"} · CH {c.earfcn ?? "—"}
                        </div>
                      </div>
                      <div className="text-right font-mono-num text-xs shrink-0">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {cRsrp !== null ? `${cRsrp} dBm` : "—"}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          SINR {cSinr !== null ? `${cSinr} dB` : "—"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>

        {/* Connection Quality & WAN */}
        <Card className="p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("dash.latencyTitle")}
              </h2>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {conn?.ping_target || "1.1.1.1"}
              </span>
            </div>
            <LatencySparkline samples={conn?.latency_history ?? []} />
          </div>

          <div className="space-y-1.5 text-xs border-t border-[var(--border-subtle)] pt-3">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">{t("dash.wanIp")}</span>
              <span className="font-mono-num text-[var(--text-primary)] truncate">
                {net?.wan_ipv4 || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">{t("dash.apn")}</span>
              <span className="font-mono-num text-[var(--text-primary)] truncate">
                {net?.apn || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">{t("dash.dns")}</span>
              <span className="font-mono-num text-[var(--text-primary)] truncate">
                {[net?.primary_dns, net?.secondary_dns].filter(Boolean).join(", ") || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">{t("dash.avg")}</span>
              <span className="font-mono-num text-[var(--text-primary)]">
                {formatLatency(conn?.avg_latency_ms)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* 5. COLLAPSIBLE EXTRA DETAILS (History Chart, Device Identity, Recent Events) */}
      <button
        type="button"
        onClick={() => setShowMore((v) => !v)}
        className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2.5 text-left">
          <Gauge className="w-4 h-4 text-[var(--accent)] dark:text-[var(--accent-bright)] shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
            {lang === "vi"
              ? "Biểu đồ lịch sử sóng, Thông tin thiết bị (IMEI/ICCID) & Sự kiện mạng"
              : "Signal History Chart, Device Identity (IMEI/ICCID) & Network Events"}
          </span>
        </div>
        {showMore ? (
          <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        )}
      </button>

      {showMore && (
        <div className="qm-fade space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("dash.signalHistory")}
              </h2>
              <div className="flex items-center rounded-lg border border-[var(--border-subtle)] p-0.5 bg-[var(--bg-subtle)]">
                <button
                  type="button"
                  onClick={() => setChartMetric("rsrp")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    chartMetric === "rsrp"
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  RSRP
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric("sinr")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    chartMetric === "sinr"
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  SINR
                </button>
              </div>
            </div>
            <SignalHistoryChart
              entries={history}
              metric={chartMetric}
              emptyText={t("dash.noHistory")}
            />
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-[var(--accent)] dark:text-[var(--accent-bright)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("dash.deviceInfo")}
                  </h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowSecrets((s) => !s)}>
                  {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showSecrets ? t("dash.hideSecrets") : t("dash.showSecrets")}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  ["Model", dev?.model || "—"],
                  ["Firmware", dev?.firmware || "—"],
                  ["IMEI", maskSecret(dev?.imei, showSecrets)],
                  ["ICCID", maskSecret(dev?.iccid, showSecrets)],
                  ["IMSI", maskSecret(dev?.imsi, showSecrets)],
                  ["MIMO", dev?.mimo || "—"],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2">
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">{k}</div>
                    <div className="font-mono-num text-[var(--text-primary)] truncate mt-0.5">
                      {v}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
                {t("dash.events")}
              </h2>
              {events.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-6 text-center">
                  {t("dash.noEvents")}
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {events.map((ev, idx) => (
                    <div
                      key={`${ev.timestamp}-${idx}`}
                      className="flex items-start gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs"
                    >
                      <span
                        className={`w-2 h-2 rounded-full mt-1 shrink-0 ${
                          ev.severity === "error"
                            ? "bg-rose-400"
                            : ev.severity === "warning"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[var(--text-primary)] leading-snug">{ev.message}</div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                          {formatRelativeTime(ev.timestamp, lang)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Confirm Reconnect / Reboot */}
      <Modal
        open={confirmAction !== null}
        onClose={() => !actionBusy && setConfirmAction(null)}
        title={confirmAction === "reboot" ? t("dlg.rebootTitle") : t("dlg.reconnectTitle")}
        description={confirmAction === "reboot" ? t("dlg.rebootBody") : t("dlg.reconnectBody")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAction(null)} disabled={actionBusy}>
              {t("app.cancel")}
            </Button>
            <Button
              variant={confirmAction === "reboot" ? "danger" : "primary"}
              loading={actionBusy}
              onClick={runPowerAction}
            >
              {t("app.confirm")}
            </Button>
          </>
        }
      />
    </div>
  );
}
