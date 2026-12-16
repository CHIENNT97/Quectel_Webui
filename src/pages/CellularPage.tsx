import React, { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  Globe,
  Power,
  Radio,
  RefreshCw,
  Save,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { cachedFetch } from "../lib/cache";
import { useI18n } from "../lib/i18n";
import { useModemStatus } from "../hooks/useModemStatus";
import { useToast } from "../lib/toast";
import type { ApnResponse, CellularSettingsResponse, ImeiResponse } from "../types/api";
import { Badge, Button, Card, Modal, SectionHeader, Skeleton } from "../components/ui";

export function CellularPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { refresh: refreshModem } = useModemStatus();
  const toast = useToast();

  // Cellular settings
  const [cell, setCell] = useState<CellularSettingsResponse | null>(null);
  const [loadingCell, setLoadingCell] = useState(false);
  const [savingCell, setSavingCell] = useState(false);
  const [modePref, setModePref] = useState("AUTO");
  const [nr5gMode, setNr5gMode] = useState(0);
  const [simSlot, setSimSlot] = useState(1);
  const [cfun, setCfun] = useState(1);
  const [roamPref, setRoamPref] = useState(255);

  // APN settings
  const [apnData, setApnData] = useState<ApnResponse | null>(null);
  const [apnName, setApnName] = useState("");
  const [pdpType, setPdpType] = useState("IPV4V6");
  const [apnCid, setApnCid] = useState(1);
  const [savingApn, setSavingApn] = useState(false);

  // IMEI
  const [imeiData, setImeiData] = useState<ImeiResponse | null>(null);
  const [newImei, setNewImei] = useState("");
  const [savingImei, setSavingImei] = useState(false);

  // Power dialog
  const [powerModal, setPowerModal] = useState<"reconnect" | "reboot" | null>(null);
  const [powerBusy, setPowerBusy] = useState(false);

  // Progressive non-blocking load: each card populates the instant its endpoint returns
  const loadAll = useCallback(async (force = false) => {
    setLoadingCell(true);
    const p1 = cachedFetch<CellularSettingsResponse>(
      CGI.cellularSettings,
      () => apiFetch<CellularSettingsResponse>(CGI.cellularSettings),
      { maxAgeMs: 25_000, force },
    )
      .then((res) => {
        if (res.success && res.settings) {
          setCell(res);
          const s = res.settings;
          setModePref(s.mode_pref || "AUTO");
          setNr5gMode(s.nr5g_mode ?? 0);
          setSimSlot(s.sim_slot ?? 1);
          setCfun(s.cfun ?? 1);
          setRoamPref(s.roam_pref ?? 255);
        }
      })
      .catch(() => {});

    const p2 = cachedFetch<ApnResponse>(
      CGI.apn,
      () => apiFetch<ApnResponse>(CGI.apn),
      { maxAgeMs: 25_000, force },
    )
      .then((res) => {
        if (res.success) {
          setApnData(res);
          setApnName(res.apn?.apn || "");
          setPdpType(res.apn?.pdp_type || "IPV4V6");
          setApnCid(res.apn?.cid || res.internet_cid || 1);
        }
      })
      .catch(() => {});

    const p3 = cachedFetch<ImeiResponse>(
      CGI.imei,
      () => apiFetch<ImeiResponse>(CGI.imei),
      { maxAgeMs: 60_000, force },
    )
      .then((res) => {
        if (res.success) setImeiData(res);
      })
      .catch(() => {});

    await Promise.allSettled([p1, p2, p3]);
    setLoadingCell(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveCellular = async () => {
    setSavingCell(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.cellularSettings,
        {
          mode_pref: modePref,
          nr5g_mode: nr5gMode,
          sim_slot: simSlot,
          cfun,
          roam_pref: roamPref,
        },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Save failed");
      toast.success(t("cell.saved"));
      await loadAll(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingCell(false);
    }
  };

  const saveApn = async () => {
    if (!apnName.trim()) return;
    setSavingApn(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.apn,
        { action: "save", apn: apnName.trim(), pdp_type: pdpType, cid: apnCid },
        { timeoutMs: 30000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "APN save failed");
      toast.success(t("cell.saved"));
      await loadAll(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "APN save failed");
    } finally {
      setSavingApn(false);
    }
  };

  const deactivateApn = async () => {
    setSavingApn(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.apn,
        { action: "deactivate" },
        { timeoutMs: 30000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Deactivate failed");
      toast.success(t("cell.saved"));
      await loadAll(true);
      void refreshModem();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deactivate failed");
    } finally {
      setSavingApn(false);
    }
  };

  const writeImei = async () => {
    const clean = newImei.replace(/\D/g, "");
    if (clean.length !== 15) {
      toast.warning("IMEI must be 15 digits");
      return;
    }
    setSavingImei(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.imei,
        { action: "set_imei", imei: clean },
        { timeoutMs: 20000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "IMEI write failed");
      toast.success(t("cell.saved"), t("cell.imeiWarning"));
      setNewImei("");
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "IMEI write failed");
    } finally {
      setSavingImei(false);
    }
  };

  const runPowerAction = async () => {
    if (!powerModal) return;
    setPowerBusy(true);
    try {
      if (powerModal === "reconnect") {
        const res = await apiPost<{ success: boolean; detail?: string; error?: string }>(
          CGI.reboot,
          { action: "reconnect" },
          { timeoutMs: 25000 },
        );
        if (!res.success) throw new Error(res.detail || res.error || "Reconnect failed");
        toast.success(t("dlg.reconnectOk"));
        void refreshModem();
      } else {
        await apiPost(CGI.reboot, undefined, { timeoutMs: 12000 });
        toast.warning(t("dlg.rebootSent"));
      }
      setPowerModal(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Power action failed");
    } finally {
      setPowerBusy(false);
    }
  };

  return (
    <div className="qm-fade space-y-5">
      {!embedded && (
        <SectionHeader
          title={t("cell.title")}
          subtitle={t("cell.subtitle")}
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadAll(true)}>
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCell ? "animate-spin" : ""}`} />
              {t("app.refresh")}
            </Button>
          }
        />
      )}

      {/* Progressive grid: renders immediately with zero blocking skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Radio & Network Settings */}
          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[var(--accent-bright)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("cell.radioTitle")}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.modePref")}
                  </label>
                  <select
                    value={modePref}
                    onChange={(e) => setModePref(e.target.value)}
                    className="qm-input w-full h-10 px-3 text-xs font-medium"
                  >
                    <option value="AUTO">AUTO (5G + 4G + 3G)</option>
                    <option value="LTE:NR5G">5G + 4G LTE Only</option>
                    <option value="NR5G">5G NR Only</option>
                    <option value="LTE">4G LTE Only</option>
                    <option value="WCDMA">3G WCDMA Only</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.nr5gMode")}
                  </label>
                  <select
                    value={nr5gMode}
                    onChange={(e) => setNr5gMode(Number(e.target.value))}
                    className="qm-input w-full h-10 px-3 text-xs font-medium"
                  >
                    <option value={0}>{t("cell.nr5gBoth")}</option>
                    <option value={2}>{t("cell.nr5gNsa")}</option>
                    <option value={1}>{t("cell.nr5gSa")}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.simSlot")}
                  </label>
                  <select
                    value={simSlot}
                    onChange={(e) => setSimSlot(Number(e.target.value))}
                    className="qm-input w-full h-10 px-3 text-xs font-medium"
                  >
                    <option value={1}>SIM Slot 1</option>
                    <option value={2}>SIM Slot 2</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.cfun")}
                  </label>
                  <select
                    value={cfun}
                    onChange={(e) => setCfun(Number(e.target.value))}
                    className="qm-input w-full h-10 px-3 text-xs font-medium"
                  >
                    <option value={1}>{t("cell.cfunOn")}</option>
                    <option value={4}>{t("cell.cfunAirplane")}</option>
                    <option value={0}>{t("cell.cfunMin")}</option>
                  </select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.roaming")}
                  </label>
                  <select
                    value={roamPref}
                    onChange={(e) => setRoamPref(Number(e.target.value))}
                    className="qm-input w-full h-10 px-3 text-xs font-medium"
                  >
                    <option value={255}>{t("cell.roamAny")}</option>
                    <option value={1}>{t("cell.roamHome")}</option>
                  </select>
                </div>
              </div>

              {cell?.dual_slot && cell.dual_slot.length > 0 && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {cell.dual_slot.map((s) => (
                    <div
                      key={s.slot}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        s.active
                          ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="font-semibold text-[var(--text-primary)]">
                        SIM {s.slot} {s.active ? "★" : ""}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)] truncate">
                        {s.iccid || "—"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-[var(--border-subtle)]">
              <Button loading={savingCell} onClick={saveCellular}>
                <Save className="w-4 h-4" />
                {t("app.save")}
              </Button>
            </div>
          </Card>

          {/* APN Management */}
          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[var(--accent-bright)]" />
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("cell.apnTitle")}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {t("cell.apnDesc")}
                    </p>
                  </div>
                </div>
                <Badge tone={apnData?.active ? "accent" : "neutral"}>
                  {apnData?.active ? t("app.enabled") : t("app.auto")}
                </Badge>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("cell.apnName")}
                  </label>
                  <input
                    type="text"
                    value={apnName}
                    onChange={(e) => setApnName(e.target.value)}
                    placeholder="v-internet, m3-world, internet..."
                    className="qm-input w-full h-10 px-3 text-xs font-mono-num"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--text-secondary)]">
                      {t("cell.pdpType")}
                    </label>
                    <select
                      value={pdpType}
                      onChange={(e) => setPdpType(e.target.value)}
                      className="qm-input w-full h-10 px-3 text-xs font-mono-num"
                    >
                      <option value="IPV4V6">IPv4 / IPv6</option>
                      <option value="IP">IPv4 Only</option>
                      <option value="IPV6">IPv6 Only</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--text-secondary)]">
                      {t("cell.cid")}
                    </label>
                    <select
                      value={apnCid}
                      onChange={(e) => setApnCid(Number(e.target.value))}
                      className="qm-input w-full h-10 px-3 text-xs font-mono-num"
                    >
                      {(apnData?.cids && apnData.cids.length > 0
                        ? apnData.cids
                        : [
                            { cid: 1, apn: "default", apn_type: "internet" },
                            { cid: 2, apn: "", apn_type: "" },
                            { cid: 3, apn: "", apn_type: "" },
                          ]
                      ).map((c) => {
                        const isProtected = /ims|sos/i.test(c.apn_type || c.apn || "");
                        return (
                          <option key={c.cid} value={c.cid} disabled={isProtected}>
                            CID {c.cid}
                            {c.apn ? ` — ${c.apn}` : ""}
                            {isProtected ? " (IMS/Protected)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
              {Boolean(apnData?.active) && (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={savingApn}
                  onClick={deactivateApn}
                >
                  {t("cell.apnDeactivate")}
                </Button>
              )}
              <Button loading={savingApn} disabled={!apnName.trim()} onClick={saveApn}>
                <Save className="w-4 h-4" />
                {t("app.apply")}
              </Button>
            </div>
          </Card>

          {/* IMEI Management */}
          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[var(--accent-bright)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("cell.imeiTitle")}
                </h2>
              </div>

              <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">{t("cell.imeiCurrent")}</span>
                <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                  {imeiData?.current_imei || "—"}
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-[var(--text-secondary)]">
                  {t("cell.imeiNew")}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={15}
                    value={newImei}
                    onChange={(e) => setNewImei(e.target.value.replace(/\D/g, ""))}
                    placeholder="861234567890123"
                    className="qm-input flex-1 h-10 px-3 text-xs font-mono-num"
                  />
                  <Button
                    loading={savingImei}
                    disabled={newImei.length !== 15}
                    onClick={writeImei}
                  >
                    {t("cell.imeiApply")}
                  </Button>
                </div>
              </div>

              <div className="flex items-start gap-2 text-xs text-amber-400/90">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{t("cell.imeiWarning")}</span>
              </div>
            </div>
          </Card>

          {/* Power & Reconnect */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--accent-bright)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t("cell.powerTitle")}
              </h2>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("nav.reconnect")}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {t("cell.reconnectDesc")}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPowerModal("reconnect")}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t("nav.reconnect")}
                </Button>
              </div>

              <div className="rounded-xl border border-rose-500/25 bg-rose-500/8 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-rose-300">
                    {t("nav.reboot")}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {t("cell.rebootDesc")}
                  </div>
                </div>
                <Button variant="danger" size="sm" onClick={() => setPowerModal("reboot")}>
                  <Power className="w-3.5 h-3.5" />
                  {t("nav.reboot")}
                </Button>
              </div>
            </div>
          </Card>
        </div>

      <Modal
        open={powerModal !== null}
        onClose={() => !powerBusy && setPowerModal(null)}
        title={powerModal === "reboot" ? t("dlg.rebootTitle") : t("dlg.reconnectTitle")}
        description={powerModal === "reboot" ? t("dlg.rebootBody") : t("dlg.reconnectBody")}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setPowerModal(null)}
              disabled={powerBusy}
            >
              {t("app.cancel")}
            </Button>
            <Button
              variant={powerModal === "reboot" ? "danger" : "primary"}
              loading={powerBusy}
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
