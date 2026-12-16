import React, { useCallback, useEffect, useState } from "react";
import {
  Cable,
  Globe,
  Laptop,
  RefreshCw,
  Save,
  Shield,
  Sliders,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { cachedFetch } from "../lib/cache";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import type {
  CustomDnsResponse,
  EthernetStatusResponse,
  LanDevice,
  MtuResponse,
  TtlResponse,
} from "../types/api";
import { Badge, Button, Card, SectionHeader, Skeleton, Switch } from "../components/ui";
import { LanAccessCard } from "../components/LanAccessCard";

const DNS_PRESETS = [
  { name: "Cloudflare", servers: "1.1.1.1,1.0.0.1" },
  { name: "Google", servers: "8.8.8.8,8.8.4.4" },
  { name: "Quad9", servers: "9.9.9.9,149.112.112.112" },
  { name: "AdGuard", servers: "94.140.14.14,94.140.15.15" },
];

export function NetworkPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();

  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Ethernet
  const [eth, setEth] = useState<EthernetStatusResponse | null>(null);
  const [speedLimit, setSpeedLimit] = useState("auto");
  const [savingEth, setSavingEth] = useState(false);

  // LAN devices
  const [devices, setDevices] = useState<LanDevice[]>([]);

  // TTL / MTU
  const [ttl, setTtl] = useState("0");
  const [hl, setHl] = useState("0");
  const [ttlEnabled, setTtlEnabled] = useState(false);
  const [savingTtl, setSavingTtl] = useState(false);

  const [mtu, setMtu] = useState("1500");
  const [mtuEnabled, setMtuEnabled] = useState(false);
  const [savingMtu, setSavingMtu] = useState(false);

  // Custom DNS
  const [dnsData, setDnsData] = useState<CustomDnsResponse | null>(null);
  const [dnsEnabled, setDnsEnabled] = useState(false);
  const [ignoreCarrier, setIgnoreCarrier] = useState(true);
  const [dnsServers, setDnsServers] = useState("1.1.1.1,1.0.0.1");
  const [savingDns, setSavingDns] = useState(false);

  // Progressive non-blocking load: every card renders instantly and fills in as it arrives
  const loadAll = useCallback(async (force = false) => {
    setLoading(true);
    const tasks = [
      cachedFetch<EthernetStatusResponse>(
        CGI.ethernet,
        () => apiFetch<EthernetStatusResponse>(CGI.ethernet),
        { maxAgeMs: 20_000, force },
      )
        .then((res) => {
          if (res.success) {
            setEth(res);
            setSpeedLimit(res.speed_limit || "auto");
          }
        })
        .catch(() => {}),
      cachedFetch<{ success: boolean; devices?: LanDevice[] }>(
        CGI.lanDevices,
        () => apiFetch<{ success: boolean; devices?: LanDevice[] }>(CGI.lanDevices),
        { maxAgeMs: 20_000, force },
      )
        .then((res) => {
          if (res.success) setDevices(Array.isArray(res.devices) ? res.devices : []);
        })
        .catch(() => {}),
      cachedFetch<TtlResponse>(
        CGI.ttl,
        () => apiFetch<TtlResponse>(CGI.ttl),
        { maxAgeMs: 30_000, force },
      )
        .then((res) => {
          if (res.success) {
            setTtlEnabled(Boolean(res.is_enabled));
            setTtl(String(res.ttl ?? 0));
            setHl(String(res.hl ?? 0));
          }
        })
        .catch(() => {}),
      cachedFetch<MtuResponse>(
        CGI.mtu,
        () => apiFetch<MtuResponse>(CGI.mtu),
        { maxAgeMs: 30_000, force },
      )
        .then((res) => {
          if (res.success) {
            setMtuEnabled(Boolean(res.is_enabled));
            setMtu(String(res.current_value ?? 1500));
          }
        })
        .catch(() => {}),
      cachedFetch<CustomDnsResponse>(
        CGI.customDns,
        () => apiFetch<CustomDnsResponse>(CGI.customDns),
        { maxAgeMs: 30_000, force },
      )
        .then((res) => {
          setDnsData(res);
          setDnsEnabled(Boolean(res.enabled));
          setIgnoreCarrier(Boolean(res.ignoreCarrier ?? res.ignore_carrier ?? true));
          if (res.servers?.length) setDnsServers(res.servers.join(","));
        })
        .catch(() => {}),
    ];
    await Promise.allSettled(tasks);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyEthSpeed = async () => {
    setSavingEth(true);
    try {
      const res = await apiPost<EthernetStatusResponse>(
        CGI.ethernet,
        { speed_limit: speedLimit },
        { timeoutMs: 20000 },
      );
      if (res && !res.success) {
        throw new Error(res.detail || res.error || "Ethernet update failed");
      }
      toast.success(t("cell.saved"));
      window.setTimeout(() => void loadAll(true), (res?.disconnect_window_seconds ?? 6) * 1000);
    } catch {
      // PHY bounce may drop the POST connection while succeeding
      toast.info(t("net.speedLimitNote"));
      window.setTimeout(() => void loadAll(true), 8000);
    } finally {
      setSavingEth(false);
    }
  };

  const saveTtl = async () => {
    setSavingTtl(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.ttl,
        { ttl: Number(ttl) || 0, hl: Number(hl) || 0 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "TTL update failed");
      toast.success(t("cell.saved"));
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "TTL update failed");
    } finally {
      setSavingTtl(false);
    }
  };

  const saveMtu = async (disable = false) => {
    setSavingMtu(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.mtu,
        { mtu: disable ? "disable" : Number(mtu) || 1500 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "MTU update failed");
      toast.success(t("cell.saved"));
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "MTU update failed");
    } finally {
      setSavingMtu(false);
    }
  };

  const saveDns = async () => {
    setSavingDns(true);
    try {
      const res = await apiPost<{ success?: boolean; error?: string; detail?: string }>(
        CGI.customDns,
        {
          action: "save",
          enabled: dnsEnabled,
          ignore_carrier: ignoreCarrier,
          servers: dnsServers.replace(/\s+/g, ""),
        },
      );
      if (res.success === false) {
        throw new Error(res.detail || res.error || "DNS save failed");
      }
      toast.success(t("cell.saved"));
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "DNS save failed");
    } finally {
      setSavingDns(false);
    }
  };

  const linkUp = eth?.link_status?.toLowerCase() === "up";

  return (
    <div className="qm-fade space-y-5">
      {!embedded && (
        <SectionHeader
          title={t("net.title")}
          subtitle={t("net.subtitle")}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setRefreshTick((n) => n + 1);
                void loadAll(true);
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {t("app.refresh")}
            </Button>
          }
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* LAN IP & Web Port Access Card */}
          <LanAccessCard refreshSignal={refreshTick} />

          {/* Ethernet Port */}
          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cable className="w-4 h-4 text-[var(--accent-bright)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("net.ethTitle")}
                  </h2>
                </div>
                <Badge tone={linkUp ? "success" : "neutral"}>
                  {linkUp ? t("net.linkUp") : t("net.linkDown")}
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">{t("net.speed")}</div>
                  <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-1">
                    {eth?.speed || "—"}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">{t("net.duplex")}</div>
                  <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-1">
                    {eth?.duplex || "—"}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">{t("net.autoneg")}</div>
                  <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-1">
                    {eth?.auto_negotiation || "—"}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-[var(--text-secondary)]">
                  {t("net.speedLimit")}
                </label>
                <div className="flex gap-2">
                  <select
                    value={speedLimit}
                    onChange={(e) => setSpeedLimit(e.target.value)}
                    disabled={eth?.interface_present === false}
                    className="qm-input flex-1 h-10 px-3 text-xs font-medium"
                  >
                    <option value="auto">{t("app.auto")} (Max)</option>
                    <option value="100">100 Mbps</option>
                    <option value="1000">1000 Mbps (1 Gbps)</option>
                    {eth?.supports_2500 && <option value="2500">2500 Mbps (2.5 Gbps)</option>}
                  </select>
                  <Button
                    loading={savingEth}
                    disabled={eth?.interface_present === false}
                    onClick={applyEthSpeed}
                  >
                    {t("app.apply")}
                  </Button>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {t("net.speedLimitNote")}
                </p>
              </div>
            </div>
          </Card>

          {/* Custom DNS */}
          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[var(--accent-bright)]" />
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("net.dnsTitle")}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">{t("net.dnsDesc")}</p>
                  </div>
                </div>
                <Switch
                  checked={dnsEnabled}
                  onChange={setDnsEnabled}
                  label={t("net.dnsEnable")}
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {t("net.dnsIgnoreCarrier")}
                  </span>
                  <Switch
                    checked={ignoreCarrier}
                    onChange={setIgnoreCarrier}
                    label={t("net.dnsIgnoreCarrier")}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("net.dnsServers")}
                  </label>
                  <input
                    type="text"
                    value={dnsServers}
                    onChange={(e) => setDnsServers(e.target.value)}
                    placeholder="1.1.1.1,1.0.0.1"
                    className="qm-input w-full h-10 px-3 text-xs font-mono-num"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-muted)] mr-1">
                    {t("net.dnsPresets")}
                  </span>
                  {DNS_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        setDnsServers(p.servers);
                        setDnsEnabled(true);
                      }}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>

                {dnsData?.currentUpstream && dnsData.currentUpstream.length > 0 && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t("net.dnsUpstream")}:{" "}
                    <span className="font-mono-num text-[var(--text-primary)]">
                      {dnsData.currentUpstream.join(", ")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-[var(--border-subtle)]">
              <Button loading={savingDns} onClick={saveDns}>
                <Save className="w-4 h-4" />
                {t("app.save")}
              </Button>
            </div>
          </Card>

          {/* TTL & MTU */}
          <Card className="p-5 space-y-5">
            {/* TTL */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[var(--accent-bright)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("net.ttlTitle")}
                  </h2>
                </div>
                <Badge tone={ttlEnabled ? "accent" : "neutral"}>
                  {ttlEnabled ? t("app.enabled") : t("app.disabled")}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{t("net.ttlDesc")}</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                    IPv4 TTL
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={ttl}
                    onChange={(e) => setTtl(e.target.value)}
                    className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                    IPv6 Hop Limit
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={hl}
                    onChange={(e) => setHl(e.target.value)}
                    className="qm-input w-full h-9 px-3 text-xs font-mono-num"
                  />
                </div>
                <Button
                  size="sm"
                  className="h-9"
                  loading={savingTtl}
                  onClick={saveTtl}
                >
                  {t("app.apply")}
                </Button>
              </div>
              <div className="flex gap-1.5">
                {[0, 64, 65, 128].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setTtl(String(val));
                      setHl(String(val));
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-mono-num bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    {val === 0 ? "Off (0)" : val}
                  </button>
                ))}
              </div>
            </div>

            {/* MTU */}
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[var(--accent-bright)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("net.mtuTitle")}
                  </h2>
                </div>
                <Badge tone={mtuEnabled ? "accent" : "neutral"}>
                  {mtuEnabled ? `${mtu}` : t("app.auto")}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{t("net.mtuDesc")}</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="number"
                  min={576}
                  max={1500}
                  value={mtu}
                  onChange={(e) => setMtu(e.target.value)}
                  className="qm-input w-32 h-9 px-3 text-xs font-mono-num"
                />
                <Button size="sm" loading={savingMtu} onClick={() => void saveMtu(false)}>
                  {t("app.apply")}
                </Button>
                {mtuEnabled && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={savingMtu}
                    onClick={() => void saveMtu(true)}
                  >
                    {t("app.reset")}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Connected LAN Devices */}
          <Card className="p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[var(--accent-bright)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("net.devicesTitle")}
                </h2>
              </div>
              <Badge tone="neutral">{devices.length}</Badge>
            </div>

            {devices.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)] py-10">
                {t("net.noDevices")}
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {devices.map((d) => (
                  <div
                    key={d.mac}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] truncate">
                        {d.hostname || t("app.unknown")}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {d.mac}
                      </div>
                    </div>
                    <span className="font-mono-num font-semibold text-[var(--accent-bright)] shrink-0">
                      {d.ip || "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
    </div>
  );
}
