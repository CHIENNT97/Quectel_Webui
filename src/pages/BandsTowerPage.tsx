import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Crosshair,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Unlock,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { cachedFetch } from "../lib/cache";
import { useI18n } from "../lib/i18n";
import { useModemStatus } from "../hooks/useModemStatus";
import { useToast } from "../lib/toast";
import { parseBandList } from "../lib/rf";
import type {
  BandCurrentResponse,
  LteLockCell,
  NrSaLockCell,
  TowerStatusResponse,
} from "../types/api";
import { Badge, Button, Card, SectionHeader, Skeleton, Switch } from "../components/ui";

type BandCategory = "lte" | "nsa_nr5g" | "sa_nr5g";

export function BandsTowerPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { status, refresh: refreshModem } = useModemStatus();
  const toast = useToast();

  const [tab, setTab] = useState<"bands" | "tower">("bands");

  // --- Band locking state ---
  const [bandData, setBandData] = useState<BandCurrentResponse | null>(null);
  const [loadingBands, setLoadingBands] = useState(false);
  const [savingBand, setSavingBand] = useState<BandCategory | null>(null);
  const [savingFailover, setSavingFailover] = useState(false);

  const [selected, setSelected] = useState<Record<BandCategory, string[]>>({
    lte: [],
    nsa_nr5g: [],
    sa_nr5g: [],
  });

  // --- Tower locking state ---
  const [towerData, setTowerData] = useState<TowerStatusResponse | null>(null);
  const [loadingTower, setLoadingTower] = useState(false);
  const [lteCells, setLteCells] = useState<Array<{ earfcn: string; pci: string }>>([
    { earfcn: "", pci: "" },
  ]);
  const [nrCell, setNrCell] = useState({ pci: "", arfcn: "", scs: "30", band: "" });
  const [lteBusy, setLteBusy] = useState(false);
  const [nrBusy, setNrBusy] = useState(false);
  const [towerSettingsBusy, setTowerSettingsBusy] = useState(false);
  const [failoverThreshold, setFailoverThreshold] = useState("-115");

  const supported = useMemo<Record<BandCategory, string[]>>(
    () => ({
      lte: parseBandList(status?.device.supported_lte_bands),
      nsa_nr5g: parseBandList(status?.device.supported_nsa_nr5g_bands),
      sa_nr5g: parseBandList(status?.device.supported_sa_nr5g_bands),
    }),
    [status],
  );

  // Active bands currently serving
  const activeBands = useMemo(() => {
    const lteSet = new Set<string>();
    const nrSet = new Set<string>();
    const pushBand = (b: string | undefined, tech?: string) => {
      if (!b) return;
      const num = b.replace(/[^\d]/g, "");
      if (!num) return;
      if (tech === "NR" || /^n/i.test(b)) nrSet.add(num);
      else lteSet.add(num);
    };
    pushBand(status?.lte.band, "LTE");
    pushBand(status?.nr.band, "NR");
    status?.network.carrier_components.forEach((c) => pushBand(c.band, c.technology));
    return { lte: lteSet, nr: nrSet };
  }, [status]);

  const loadBands = useCallback(async (force = false) => {
    setLoadingBands(true);
    try {
      const res = await cachedFetch<BandCurrentResponse>(
        CGI.bandsCurrent,
        () => apiFetch<BandCurrentResponse>(CGI.bandsCurrent),
        { maxAgeMs: 25_000, force },
      );
      setBandData(res);
      if (res.current) {
        setSelected({
          lte: parseBandList(res.current.lte_bands),
          nsa_nr5g: parseBandList(res.current.nsa_nr5g_bands),
          sa_nr5g: parseBandList(res.current.sa_nr5g_bands),
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load bands");
    } finally {
      setLoadingBands(false);
    }
  }, [bandData, toast]);

  const loadTower = useCallback(async (force = false) => {
    setLoadingTower(true);
    try {
      const res = await cachedFetch<TowerStatusResponse>(
        CGI.towerStatus,
        () => apiFetch<TowerStatusResponse>(CGI.towerStatus),
        { maxAgeMs: 25_000, force },
      );
      setTowerData(res);
      if (res.modem_state?.lte_cells?.length) {
        setLteCells(
          res.modem_state.lte_cells.map((c) => ({
            earfcn: String(c.earfcn),
            pci: String(c.pci),
          })),
        );
      }
      if (res.modem_state?.nr_cell) {
        const c = res.modem_state.nr_cell;
        setNrCell({
          pci: String(c.pci),
          arfcn: String(c.arfcn),
          scs: String(c.scs || 30),
          band: String(c.band),
        });
      }
      if (res.config?.failover?.threshold !== undefined) {
        setFailoverThreshold(String(res.config.failover.threshold));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load tower lock status");
    } finally {
      setLoadingTower(false);
    }
  }, [towerData, toast]);

  // Lazy load: only fetch bands on mount; fetch tower ONLY when user clicks Tower tab!
  useEffect(() => {
    if (tab === "bands") void loadBands(false);
    if (tab === "tower") void loadTower(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const toggleBand = (cat: BandCategory, b: string) => {
    setSelected((prev) => {
      const cur = prev[cat];
      const next = cur.includes(b)
        ? cur.filter((x) => x !== b)
        : [...cur, b].sort((a, z) => Number(a) - Number(z));
      return { ...prev, [cat]: next };
    });
  };

  const applyBandLock = async (cat: BandCategory, bandsToApply: string[]) => {
    if (bandsToApply.length === 0) {
      toast.warning(t("bands.selectedCount", { n: 0 }));
      return;
    }
    setSavingBand(cat);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.bandsLock,
        { band_type: cat, bands: bandsToApply.join(":") },
        { timeoutMs: 20000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Band lock failed");
      toast.success(t("bands.applied"));
      await loadBands(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Band lock failed");
    } finally {
      setSavingBand(null);
    }
  };

  const toggleBandFailover = async (enabled: boolean) => {
    setSavingFailover(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.bandsFailoverToggle,
        { enabled },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Failover update failed");
      await loadBands(true);
      toast.success(t("cell.saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failover update failed");
    } finally {
      setSavingFailover(false);
    }
  };

  // --- Tower actions ---
  const handleLockLte = async () => {
    const parsed: LteLockCell[] = lteCells
      .map((c) => ({ earfcn: Number(c.earfcn), pci: Number(c.pci) }))
      .filter((c) => Number.isInteger(c.earfcn) && c.earfcn > 0 && Number.isInteger(c.pci) && c.pci >= 0);
    if (parsed.length === 0) {
      toast.warning("EARFCN & PCI invalid");
      return;
    }
    setLteBusy(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerLock,
        { type: "lte", action: "lock", cells: parsed },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "LTE tower lock failed");
      toast.success(t("scan.lockSuccess"));
      await loadTower(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "LTE tower lock failed");
    } finally {
      setLteBusy(false);
    }
  };

  const handleUnlockLte = async () => {
    setLteBusy(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerLock,
        { type: "lte", action: "unlock" },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Unlock failed");
      toast.success(t("tower.unlocked"));
      await loadTower(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setLteBusy(false);
    }
  };

  const handleLockNr = async () => {
    const payload: NrSaLockCell = {
      pci: Number(nrCell.pci),
      arfcn: Number(nrCell.arfcn),
      scs: Number(nrCell.scs) || 30,
      band: Number(nrCell.band),
    };
    if (!payload.arfcn || !payload.band || !Number.isInteger(payload.pci)) {
      toast.warning("PCI / ARFCN / Band invalid");
      return;
    }
    setNrBusy(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerLock,
        { type: "nr_sa", action: "lock", ...payload },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "NR tower lock failed");
      toast.success(t("scan.lockSuccess"));
      await loadTower(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "NR tower lock failed");
    } finally {
      setNrBusy(false);
    }
  };

  const handleUnlockNr = async () => {
    setNrBusy(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerLock,
        { type: "nr_sa", action: "unlock" },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Unlock failed");
      toast.success(t("tower.unlocked"));
      await loadTower(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setNrBusy(false);
    }
  };

  const saveTowerSettings = async (patch: {
    persist?: boolean;
    failover_enabled?: boolean;
    failover_threshold?: number;
  }) => {
    setTowerSettingsBusy(true);
    try {
      const curCfg = towerData?.config;
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.towerSettings,
        {
          persist: patch.persist ?? curCfg?.persist ?? false,
          failover_enabled: patch.failover_enabled ?? curCfg?.failover.enabled ?? false,
          failover_threshold:
            patch.failover_threshold ?? Number(failoverThreshold) ?? curCfg?.failover.threshold ?? -115,
        },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Settings failed");
      toast.success(t("cell.saved"));
      await loadTower(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Settings failed");
    } finally {
      setTowerSettingsBusy(false);
    }
  };

  const bandSections: Array<{
    key: BandCategory;
    title: string;
    prefix: "B" | "n";
    activeSet: Set<string>;
  }> = [
    { key: "lte", title: t("bands.lte"), prefix: "B", activeSet: activeBands.lte },
    { key: "nsa_nr5g", title: t("bands.nsa"), prefix: "n", activeSet: activeBands.nr },
    { key: "sa_nr5g", title: t("bands.sa"), prefix: "n", activeSet: activeBands.nr },
  ];

  return (
    <div className="qm-fade space-y-5">
      {!embedded && (
        <SectionHeader
          title={t("bands.title")}
          subtitle={t("bands.subtitle")}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (tab === "bands") void loadBands(true);
                else void loadTower(true);
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t("app.refresh")}
            </Button>
          }
        />
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab("bands")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center gap-2 ${
            tab === "bands"
              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Radio className="w-4 h-4" />
          {t("bands.tabBands")}
        </button>
        <button
          type="button"
          onClick={() => setTab("tower")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center gap-2 ${
            tab === "tower"
              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Crosshair className="w-4 h-4" />
          {t("bands.tabTower")}
        </button>
      </div>

      {tab === "bands" ? (
        <div className="space-y-4">
          {/* Band Failover Card */}
          <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("bands.failoverTitle")}
                  </h2>
                  {bandData?.failover?.activated && (
                    <Badge tone="danger">{t("bands.failoverActive")}</Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {t("bands.failoverDesc")}
                </p>
              </div>
            </div>
            <Switch
              checked={Boolean(bandData?.failover?.enabled)}
              disabled={savingFailover || loadingBands}
              onChange={(v) => void toggleBandFailover(v)}
              label={t("bands.failoverTitle")}
            />
          </Card>

          {bandSections.map((sec) => {
              // Merge supported + currently selected so nothing is hidden
              const allBands = Array.from(
                new Set([...supported[sec.key], ...selected[sec.key]]),
              ).sort((a, b) => Number(a) - Number(b));
              const sel = selected[sec.key];
              const isBusy = savingBand === sec.key;

              return (
                <Card key={sec.key} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {sec.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        {t("bands.selectedCount", { n: sel.length })} / {allBands.length}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setSelected((p) => ({ ...p, [sec.key]: [...allBands] }))
                        }
                        disabled={isBusy || allBands.length === 0}
                      >
                        {t("bands.selectAll")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelected((p) => ({ ...p, [sec.key]: [] }))}
                        disabled={isBusy || sel.length === 0}
                      >
                        {t("bands.clearSel")}
                      </Button>
                      {supported[sec.key].length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={isBusy}
                          onClick={() => void applyBandLock(sec.key, supported[sec.key])}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          {t("bands.unlockAll")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        loading={isBusy}
                        disabled={sel.length === 0}
                        onClick={() => void applyBandLock(sec.key, sel)}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        {t("bands.applyBand")}
                      </Button>
                    </div>
                  </div>

                  {allBands.length === 0 ? (
                    <div className="text-xs text-[var(--text-muted)] py-3">
                      {t("bands.noSupported")}
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
                      {allBands.map((b) => {
                        const isSel = sel.includes(b);
                        const isLive = sec.activeSet.has(b);
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => toggleBand(sec.key, b)}
                            className={`relative flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-xs font-mono-num font-semibold cursor-pointer transition-colors ${
                              isSel
                                ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-bright)]"
                                : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            {isLive && (
                              <span
                                title={t("bands.activeBadge")}
                                className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400"
                              />
                            )}
                            {isSel && <Check className="w-3 h-3 shrink-0" />}
                            <span>
                              {sec.prefix}
                              {b}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
        </div>
      ) : (
        /* Tower Locking Tab */
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* LTE Tower Lock */}
                <Card className="p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {t("tower.lteTitle")}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {t("tower.lteDesc")}
                        </p>
                      </div>
                      <Badge
                        tone={towerData?.modem_state?.lte_locked ? "accent" : "neutral"}
                      >
                        {towerData?.modem_state?.lte_locked
                          ? t("tower.locked")
                          : t("tower.unlocked")}
                      </Badge>
                    </div>

                    <div className="mt-4 space-y-2.5">
                      {lteCells.map((cell, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            type="number"
                            placeholder="EARFCN"
                            value={cell.earfcn}
                            onChange={(e) =>
                              setLteCells((prev) =>
                                prev.map((row, idx) =>
                                  idx === i ? { ...row, earfcn: e.target.value } : row,
                                ),
                              )
                            }
                            className="qm-input flex-1 h-9 px-3 text-xs font-mono-num"
                          />
                          <input
                            type="number"
                            placeholder="PCI"
                            value={cell.pci}
                            onChange={(e) =>
                              setLteCells((prev) =>
                                prev.map((row, idx) =>
                                  idx === i ? { ...row, pci: e.target.value } : row,
                                ),
                              )
                            }
                            className="qm-input w-28 h-9 px-3 text-xs font-mono-num"
                          />
                          {lteCells.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLteCells((prev) => prev.filter((_, idx) => idx !== i))
                              }
                              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}

                      <div className="flex flex-wrap gap-2 pt-1">
                        {lteCells.length < 3 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setLteCells((p) => [...p, { earfcn: "", pci: "" }])
                            }
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {t("tower.addCell")}
                          </Button>
                        )}
                        {status?.lte.earfcn && status.lte.pci !== null && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setLteCells([
                                {
                                  earfcn: String(status.lte.earfcn),
                                  pci: String(status.lte.pci),
                                },
                              ])
                            }
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            {t("tower.useCurrent")} ({status.lte.band})
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={lteBusy}
                      onClick={handleUnlockLte}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      {t("tower.unlock")}
                    </Button>
                    <Button size="sm" loading={lteBusy} onClick={handleLockLte}>
                      <Lock className="w-3.5 h-3.5" />
                      {t("tower.lock")}
                    </Button>
                  </div>
                </Card>

                {/* NR-SA Tower Lock */}
                <Card className="p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {t("tower.nrTitle")}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {t("tower.nrDesc")}
                        </p>
                      </div>
                      <Badge
                        tone={towerData?.modem_state?.nr_locked ? "accent" : "neutral"}
                      >
                        {towerData?.modem_state?.nr_locked
                          ? t("tower.locked")
                          : t("tower.unlocked")}
                      </Badge>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                          PCI
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 245"
                          value={nrCell.pci}
                          onChange={(e) => setNrCell((p) => ({ ...p, pci: e.target.value }))}
                          className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                          NR-ARFCN
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 636666"
                          value={nrCell.arfcn}
                          onChange={(e) => setNrCell((p) => ({ ...p, arfcn: e.target.value }))}
                          className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                          SCS (kHz)
                        </label>
                        <select
                          value={nrCell.scs}
                          onChange={(e) => setNrCell((p) => ({ ...p, scs: e.target.value }))}
                          className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                        >
                          <option value="15">15 kHz</option>
                          <option value="30">30 kHz</option>
                          <option value="60">60 kHz</option>
                          <option value="120">120 kHz</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                          Band (number)
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 78"
                          value={nrCell.band}
                          onChange={(e) => setNrCell((p) => ({ ...p, band: e.target.value }))}
                          className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                        />
                      </div>
                    </div>

                    {status?.nr.arfcn && status.nr.pci !== null && (
                      <div className="mt-3">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setNrCell({
                              pci: String(status.nr.pci),
                              arfcn: String(status.nr.arfcn),
                              scs: String(status.nr.scs || 30),
                              band: status.nr.band.replace(/[^\d]/g, ""),
                            })
                          }
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          {t("tower.useCurrent")} ({status.nr.band})
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={nrBusy}
                      onClick={handleUnlockNr}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      {t("tower.unlock")}
                    </Button>
                    <Button size="sm" loading={nrBusy} onClick={handleLockNr}>
                      <Lock className="w-3.5 h-3.5" />
                      {t("tower.lock")}
                    </Button>
                  </div>
                </Card>
              </div>

              {/* Tower Persist & Failover Settings */}
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("tower.persistTitle")}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {t("tower.persistDesc")}
                    </div>
                  </div>
                  <Switch
                    checked={Boolean(towerData?.config?.persist)}
                    disabled={towerSettingsBusy}
                    onChange={(v) => void saveTowerSettings({ persist: v })}
                    label={t("tower.persistTitle")}
                  />
                </div>

                <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("tower.failoverTitle")}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {t("tower.failoverDesc")}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[var(--text-muted)]">
                        {t("tower.threshold")}:
                      </span>
                      <input
                        type="number"
                        value={failoverThreshold}
                        onChange={(e) => setFailoverThreshold(e.target.value)}
                        onBlur={() =>
                          void saveTowerSettings({
                            failover_threshold: Number(failoverThreshold) || -115,
                          })
                        }
                        className="qm-input w-20 h-8 px-2 text-xs font-mono-num text-center"
                      />
                    </div>
                    <Switch
                      checked={Boolean(towerData?.config?.failover?.enabled)}
                      disabled={towerSettingsBusy}
                      onChange={(v) => void saveTowerSettings({ failover_enabled: v })}
                      label={t("tower.failoverTitle")}
                    />
                  </div>
                </div>
              </Card>
        </div>
      )}
    </div>
  );
}
