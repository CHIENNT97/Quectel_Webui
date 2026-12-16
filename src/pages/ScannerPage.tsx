import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, Radar, Radio, Search } from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { getSignalQuality, qualityColorClass, RSRP_THRESHOLDS } from "../lib/rf";
import type { CellScanResult, NeighbourCellResult, ScanStatus } from "../types/api";
import { Badge, Button, Card, Modal, SectionHeader } from "../components/ui";

export function ScannerPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();

  const [tab, setTab] = useState<"full" | "neighbour">("full");
  const [filterRat, setFilterRat] = useState<"all" | "LTE" | "NR">("all");
  const [query, setQuery] = useState("");

  // Full scan state
  const [fullStatus, setFullStatus] = useState<ScanStatus>("idle");
  const [fullResults, setFullResults] = useState<CellScanResult[]>([]);
  const [fullError, setFullError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  // Neighbour scan state
  const [nbStatus, setNbStatus] = useState<ScanStatus>("idle");
  const [nbResults, setNbResults] = useState<NeighbourCellResult[]>([]);
  const [nbError, setNbError] = useState<string | null>(null);

  // Lock confirmation modal
  const [lockTarget, setLockTarget] = useState<{
    type: "lte" | "nr_sa";
    label: string;
    earfcn: number;
    pci: number;
    band?: number;
    scs?: number;
  } | null>(null);
  const [locking, setLocking] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Poll full scan status
  const pollFull = useCallback(async () => {
    try {
      const res = await apiFetch<{
        status: ScanStatus;
        results?: CellScanResult[];
        message?: string;
      }>(`${CGI.cellScanStatus}?_t=${Date.now()}`);
      if (!mountedRef.current) return;
      setFullStatus(res.status);
      if (res.status === "complete") {
        setFullResults(res.results ?? []);
        setFullError(null);
      } else if (res.status === "error") {
        setFullError(res.message || "Scan failed");
      }
    } catch {
      /* tolerate transient drop during sweep */
    }
  }, []);

  const pollNeighbour = useCallback(async () => {
    try {
      const res = await apiFetch<{
        status: ScanStatus;
        results?: NeighbourCellResult[];
        message?: string;
      }>(`${CGI.neighbourScanStatus}?_t=${Date.now()}`);
      if (!mountedRef.current) return;
      setNbStatus(res.status);
      if (res.status === "complete") {
        setNbResults(res.results ?? []);
        setNbError(null);
      } else if (res.status === "error") {
        setNbError(res.message || "Neighbour scan failed");
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Only query the active sub-tab on demand to avoid redundant AT-mutex calls
  useEffect(() => {
    if (tab === "full") void pollFull();
    else void pollNeighbour();
  }, [tab, pollFull, pollNeighbour]);

  useEffect(() => {
    if (fullStatus !== "running") return;
    const pollId = window.setInterval(() => void pollFull(), 2500);
    const tickId = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => {
      window.clearInterval(pollId);
      window.clearInterval(tickId);
    };
  }, [fullStatus, pollFull]);

  useEffect(() => {
    if (nbStatus !== "running") return;
    const pollId = window.setInterval(() => void pollNeighbour(), 1200);
    return () => window.clearInterval(pollId);
  }, [nbStatus, pollNeighbour]);

  const startFullScan = async () => {
    setFullError(null);
    setElapsed(0);
    setFullStatus("running");
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.cellScanStart,
      );
      if (!res.success && res.error !== "already_running") {
        setFullStatus("error");
        setFullError(res.detail || res.error || "Cannot start full scan");
      }
    } catch (err) {
      setFullStatus("error");
      setFullError(err instanceof Error ? err.message : "Failed to start scan");
    }
  };

  const startNeighbourScan = async () => {
    setNbError(null);
    setNbStatus("running");
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.neighbourScanStart,
      );
      if (!res.success && res.error !== "already_running") {
        setNbStatus("error");
        setNbError(res.detail || res.error || "Cannot start neighbour scan");
      }
    } catch (err) {
      setNbStatus("error");
      setNbError(err instanceof Error ? err.message : "Failed to start neighbour scan");
    }
  };

  const confirmLock = async () => {
    if (!lockTarget) return;
    setLocking(true);
    try {
      const body =
        lockTarget.type === "lte"
          ? {
              type: "lte",
              action: "lock",
              cells: [{ earfcn: lockTarget.earfcn, pci: lockTarget.pci }],
            }
          : {
              type: "nr_sa",
              action: "lock",
              pci: lockTarget.pci,
              arfcn: lockTarget.earfcn,
              scs: lockTarget.scs || 30,
              band: lockTarget.band || 78,
            };
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerLock,
        body,
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Tower lock failed");
      toast.success(t("scan.lockSuccess"));
      setLockTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lock failed");
    } finally {
      setLocking(false);
    }
  };

  const filteredFull = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...fullResults]
      .filter((c) => {
        if (filterRat === "LTE" && !c.networkType.toUpperCase().includes("LTE")) return false;
        if (filterRat === "NR" && !c.networkType.toUpperCase().includes("NR")) return false;
        if (!q) return true;
        return (
          String(c.pci).includes(q) ||
          String(c.band).includes(q) ||
          String(c.earfcn).includes(q) ||
          c.provider.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = a.signalStrength === 0 ? -999 : a.signalStrength;
        const bv = b.signalStrength === 0 ? -999 : b.signalStrength;
        return bv - av;
      });
  }, [fullResults, filterRat, query]);

  const filteredNb = useMemo(() => {
    return [...nbResults].sort((a, b) => {
      const av = a.signalStrength === 0 ? -999 : a.signalStrength;
      const bv = b.signalStrength === 0 ? -999 : b.signalStrength;
      return bv - av;
    });
  }, [nbResults]);

  return (
    <div className="qm-fade space-y-5">
      {!embedded && <SectionHeader title={t("scan.title")} subtitle={t("scan.subtitle")} />}

      {/* Tab Switcher & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab("full")}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center gap-2 ${
              tab === "full"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Radar className="w-4 h-4" />
            {t("scan.fullTab")}
          </button>
          <button
            type="button"
            onClick={() => setTab("neighbour")}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center gap-2 ${
              tab === "neighbour"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Radio className="w-4 h-4" />
            {t("scan.neighbourTab")}
          </button>
        </div>

        {tab === "full" ? (
          <Button
            loading={fullStatus === "running"}
            onClick={startFullScan}
          >
            <Radar className="w-4 h-4" />
            {t("scan.startFull")}
          </Button>
        ) : (
          <Button
            loading={nbStatus === "running"}
            onClick={startNeighbourScan}
          >
            <Radio className="w-4 h-4" />
            {t("scan.startNeighbour")}
          </Button>
        )}
      </div>

      {tab === "full" ? (
        <Card className="p-5 space-y-4">
          {fullStatus === "running" && (
            <div className="rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-[var(--accent-bright)]">
              <span>{t("scan.scanningFull")}</span>
              <span className="font-mono-num font-bold shrink-0">{elapsed}s</span>
            </div>
          )}

          {fullError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {fullError}
            </div>
          )}

          {fullResults.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Badge tone="accent">
                  {t("scan.foundCount", { n: filteredFull.length })}
                </Badge>
                {(["all", "LTE", "NR"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setFilterRat(r)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      filterRat === r
                        ? "bg-[var(--accent-soft)] text-[var(--accent-bright)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {r === "all" ? t("scan.filterAll") : r === "NR" ? "5G NR" : "4G LTE"}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-60">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="PCI / Band / Carrier..."
                  className="qm-input w-full h-8 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          )}

          {filteredFull.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-[var(--text-muted)]">
              {t("scan.emptyFull")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3">RAT / Band</th>
                    <th className="py-2.5 px-3">{t("dash.carrier")}</th>
                    <th className="py-2.5 px-3">PCI</th>
                    <th className="py-2.5 px-3">EARFCN</th>
                    <th className="py-2.5 px-3">BW</th>
                    <th className="py-2.5 px-3">RSRP</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredFull.map((cell) => {
                    const isNr = cell.networkType.toUpperCase().includes("NR");
                    const rsrpVal = cell.signalStrength === 0 ? null : cell.signalStrength;
                    const q = getSignalQuality(rsrpVal, RSRP_THRESHOLDS);
                    const c = qualityColorClass(q);
                    return (
                      <tr key={cell.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded font-mono-num font-bold text-[11px] ${
                              isNr
                                ? "bg-cyan-500/20 text-cyan-400"
                                : "bg-indigo-500/20 text-indigo-400"
                            }`}
                          >
                            {isNr ? `n${cell.band}` : `B${cell.band}`}
                          </span>
                          <span className="ml-1.5 text-[11px] text-[var(--text-muted)]">
                            {cell.networkType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                          {cell.provider || `${cell.mcc}-${cell.mnc}`}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-primary)]">
                          {cell.pci}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                          {cell.earfcn}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                          {cell.bandwidth ? `${cell.bandwidth} MHz` : "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                          <span className={`font-semibold ${c.text}`}>
                            {rsrpVal !== null ? `${rsrpVal} dBm` : "—"}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setLockTarget({
                                type: isNr ? "nr_sa" : "lte",
                                label: `${isNr ? `n${cell.band}` : `B${cell.band}`} • PCI ${cell.pci} • CH ${cell.earfcn}`,
                                earfcn: cell.earfcn,
                                pci: cell.pci,
                                band: cell.band,
                                scs: cell.scs || 30,
                              })
                            }
                          >
                            <Lock className="w-3 h-3" />
                            {t("scan.lockCell")}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="p-5 space-y-4">
          {nbStatus === "running" && (
            <div className="rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] p-3.5 text-xs text-[var(--accent-bright)]">
              {t("scan.scanningNeighbour")}
            </div>
          )}
          {nbError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {nbError}
            </div>
          )}

          {filteredNb.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-[var(--text-muted)]">
              {t("scan.emptyNeighbour")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3">Type</th>
                    <th className="py-2.5 px-3">PCI</th>
                    <th className="py-2.5 px-3">ARFCN / Freq</th>
                    <th className="py-2.5 px-3">RSRP</th>
                    <th className="py-2.5 px-3">RSRQ</th>
                    <th className="py-2.5 px-3">SINR</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredNb.map((cell) => {
                    const isLte = cell.networkType.toUpperCase() === "LTE";
                    const rsrpVal = cell.signalStrength === 0 ? null : cell.signalStrength;
                    const c = qualityColorClass(getSignalQuality(rsrpVal, RSRP_THRESHOLDS));
                    return (
                      <tr key={cell.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <Badge tone={isLte ? "info" : "accent"}>
                            {cell.networkType} • {cell.cellType}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-primary)]">
                          {cell.pci || "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                          {cell.frequency || "—"}
                        </td>
                        <td className={`py-2.5 px-3 font-mono-num font-semibold ${c.text}`}>
                          {rsrpVal !== null ? `${rsrpVal} dBm` : "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                          {cell.rsrq !== null ? `${cell.rsrq} dB` : "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                          {cell.sinr !== null ? `${cell.sinr} dB` : "—"}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {isLte && cell.frequency > 0 && cell.pci > 0 ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setLockTarget({
                                  type: "lte",
                                  label: `LTE • PCI ${cell.pci} • EARFCN ${cell.frequency}`,
                                  earfcn: cell.frequency,
                                  pci: cell.pci,
                                })
                              }
                            >
                              <Lock className="w-3 h-3" />
                              {t("scan.lockCell")}
                            </Button>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Lock Cell Confirm Modal */}
      <Modal
        open={lockTarget !== null}
        onClose={() => !locking && setLockTarget(null)}
        title={t("scan.lockConfirmTitle")}
        description={lockTarget?.label}
        footer={
          <>
            <Button variant="secondary" onClick={() => setLockTarget(null)} disabled={locking}>
              {t("app.cancel")}
            </Button>
            <Button loading={locking} onClick={confirmLock}>
              <Lock className="w-3.5 h-3.5" />
              {t("tower.lock")}
            </Button>
          </>
        }
      />
    </div>
  );
}
