import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Globe, RefreshCw, Save, ShieldAlert } from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { cachedFetch } from "../lib/cache";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import type { LanConfigResponse, WebPortResponse } from "../types/api";
import { Badge, Button, Card, Modal } from "./ui";

const PREFIX_OPTIONS = [16, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
const QUICK_IPS = ["192.168.225.1", "192.168.1.1", "192.168.8.1", "10.0.0.1"];

function prefixToNetmask(prefix: number): string {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return [
    (mask >>> 24) & 0xff,
    (mask >>> 16) & 0xff,
    (mask >>> 8) & 0xff,
    mask & 0xff,
  ].join(".");
}

function validatePrivateHost(ip: string, prefix: number): "ok" | "format" | "private" | "host" {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return "format";
  const octets: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || (p.length > 1 && p[0] === "0")) return "format";
    const n = Number(p);
    if (n < 0 || n > 255) return "format";
    octets.push(n);
  }
  if (octets[0] < 1 || octets[0] > 223 || octets[0] === 127) return "format";

  const ipNum =
    ((octets[0] << 24) >>> 0) +
    (octets[1] << 16) +
    (octets[2] << 8) +
    octets[3];
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (ipNum & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;

  const privateBlocks: Array<[number, number]> = [
    [0x0a000000, 8],
    [0xac100000, 12],
    [0xc0a80000, 16],
  ];
  const insidePrivate = privateBlocks.some(([block, bp]) => {
    if (prefix < bp) return false;
    const bm = (0xffffffff << (32 - bp)) >>> 0;
    return ((network & bm) >>> 0) === block;
  });
  if (!insidePrivate) return "private";
  if (ipNum === network || ipNum === broadcast) return "host";
  return "ok";
}

export function LanAccessCard({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const { lang } = useI18n();
  const toast = useToast();
  const isVi = lang === "vi";

  // LAN IP state
  const [savedIp, setSavedIp] = useState("");
  const [savedPrefix, setSavedPrefix] = useState(24);
  const [ipInput, setIpInput] = useState("");
  const [prefix, setPrefix] = useState(24);
  const [savingIp, setSavingIp] = useState(false);
  const [confirmIpOpen, setConfirmIpOpen] = useState(false);
  const [appliedIp, setAppliedIp] = useState<{ ip: string; countdown: number } | null>(null);

  // Web Port state
  const [savedHttp, setSavedHttp] = useState(80);
  const [savedHttps, setSavedHttps] = useState(443);
  const [httpPort, setHttpPort] = useState("80");
  const [httpsPort, setHttpsPort] = useState("443");
  const [savingPort, setSavingPort] = useState(false);
  const [confirmPortOpen, setConfirmPortOpen] = useState(false);

  const load = useCallback(async (force = false) => {
    cachedFetch<LanConfigResponse>(
      CGI.lanConfig,
      () => apiFetch<LanConfigResponse>(CGI.lanConfig),
      { maxAgeMs: 30_000, force },
    )
      .then((res) => {
        if (res.success && res.ipaddr) {
          setSavedIp(res.ipaddr);
          setSavedPrefix(res.prefix ?? 24);
          setIpInput(res.ipaddr);
          setPrefix(res.prefix ?? 24);
        }
      })
      .catch(() => {});

    cachedFetch<WebPortResponse>(
      CGI.webPort,
      () => apiFetch<WebPortResponse>(CGI.webPort),
      { maxAgeMs: 30_000, force },
    )
      .then((res) => {
        if (res.success) {
          const hp = res.http_port ?? 80;
          const hsp = res.https_port ?? 443;
          setSavedHttp(hp);
          setSavedHttps(hsp);
          setHttpPort(String(hp));
          setHttpsPort(String(hsp));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void load(refreshSignal > 0);
  }, [load, refreshSignal]);

  useEffect(() => {
    if (!appliedIp || appliedIp.countdown <= 0) return;
    const id = window.setInterval(() => {
      setAppliedIp((prev) =>
        prev ? { ...prev, countdown: Math.max(0, prev.countdown - 1) } : null,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [appliedIp]);

  const ipStatus = useMemo(
    () => (ipInput ? validatePrivateHost(ipInput, prefix) : "format"),
    [ipInput, prefix],
  );
  const ipDirty = savedIp !== "" && (ipInput.trim() !== savedIp || prefix !== savedPrefix);

  const httpNum = Number(httpPort);
  const httpsNum = Number(httpsPort);
  const portValid =
    Number.isInteger(httpNum) &&
    Number.isInteger(httpsNum) &&
    httpNum >= 1 &&
    httpNum <= 65535 &&
    httpsNum >= 1 &&
    httpsNum <= 65535 &&
    httpNum !== httpsNum;
  const portDirty = httpNum !== savedHttp || httpsNum !== savedHttps;

  const newTargetUrl = useMemo(() => {
    const cleanIp = (appliedIp?.ip || ipInput.trim() || savedIp || window.location.hostname);
    const portSuffix = savedHttps && savedHttps !== 443 ? `:${savedHttps}` : "";
    return `https://${cleanIp}${portSuffix}/`;
  }, [appliedIp, ipInput, savedIp, savedHttps]);

  const applyLanIp = async () => {
    setConfirmIpOpen(false);
    setSavingIp(true);
    try {
      const cleanIp = ipInput.trim();
      const res = await apiPost<LanConfigResponse>(
        CGI.lanConfig,
        { ipaddr: cleanIp, prefix },
        { timeoutMs: 20000 },
      );
      if (!res.success) {
        throw new Error(res.detail || res.error || (isVi ? "Không thể lưu IP LAN" : "Failed to save LAN IP"));
      }
      if (!res.apply_in_progress) {
        toast.info(isVi ? "Không có thay đổi nào cần áp dụng." : "No changes to apply.");
        void load(true);
        return;
      }
      // Release deferred reboot cleanly
      fetch(CGI.rebootAck, { credentials: "same-origin", keepalive: true }).catch(() => {});
      const targetIp = res.new_ipaddr || cleanIp;
      setAppliedIp({
        ip: targetIp,
        countdown: Math.min(90, res.disconnect_window_seconds ?? 60),
      });
      toast.warning(
        isVi
          ? `Modem đang khởi động lại sang IP ${targetIp}`
          : `Modem rebooting to ${targetIp}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update LAN IP");
    } finally {
      setSavingIp(false);
    }
  };

  const applyWebPort = async () => {
    setConfirmPortOpen(false);
    setSavingPort(true);
    try {
      const res = await apiPost<WebPortResponse>(
        CGI.webPort,
        { http_port: httpNum, https_port: httpsNum },
        { timeoutMs: 15000 },
      );
      if (!res.success) {
        throw new Error(res.detail || res.error || "Failed to update Web ports");
      }
      const nextHttps = res.https_port ?? httpsNum;
      const nextHttp = res.http_port ?? httpNum;
      setSavedHttp(nextHttp);
      setSavedHttps(nextHttps);
      const nextUrl = `https://${window.location.hostname}${nextHttps !== 443 ? `:${nextHttps}` : ""}/`;
      toast.success(
        isVi ? "Đã cập nhật cổng Web!" : "Web ports updated!",
        isVi ? `Đang chuyển sang ${nextUrl}` : `Redirecting to ${nextUrl}`,
      );
      if (res.apply_in_progress) {
        window.setTimeout(() => {
          window.location.href = nextUrl;
        }, 2500);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update Web ports");
    } finally {
      setSavingPort(false);
    }
  };

  return (
    <Card className="p-5 lg:col-span-2 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[var(--accent)] dark:text-[var(--accent-bright)]" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {isVi ? "Địa chỉ IP & Cổng truy cập Web" : "Web Access IP & Ports"}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isVi
                ? "Đổi địa chỉ IP LAN (bridge0) để vào giao diện quản trị hoặc đổi cổng HTTP / HTTPS."
                : "Change the LAN gateway IP (bridge0) used to open this console, or customize HTTP/HTTPS ports."}
            </p>
          </div>
        </div>
        {savedIp && (
          <Badge tone="accent">
            {savedIp}/{savedPrefix}
          </Badge>
        )}
      </div>

      {appliedIp ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-600 dark:text-amber-300">
            <RefreshCw className="w-4 h-4 shrink-0 mt-0.5 animate-spin" />
            <div>
              <div className="font-semibold">
                {isVi
                  ? `Modem đang khởi động lại với IP mới: ${appliedIp.ip}`
                  : `Modem is rebooting with new IP: ${appliedIp.ip}`}
              </div>
              <div className="text-xs opacity-90 mt-0.5">
                {appliedIp.countdown > 0
                  ? isVi
                    ? `Vui lòng đợi khoảng ${appliedIp.countdown} giây (hoặc rút cắm lại cáp mạng để nhận IP mới).`
                    : `Please wait ~${appliedIp.countdown}s for the modem to come back online.`
                  : isVi
                    ? "Modem đã sẵn sàng — bấm liên kết bên dưới để mở trang quản trị ở IP mới."
                    : "Modem should be ready — click below to open the new address."}
              </div>
            </div>
          </div>
          <a
            href={newTargetUrl}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold qm-btn-primary"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {newTargetUrl}
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: LAN IP & Subnet */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7 space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  {isVi ? "Địa chỉ IP vào Web (LAN IPv4)" : "LAN IPv4 Address"}
                </label>
                <input
                  type="text"
                  value={ipInput}
                  onChange={(e) => setIpInput(e.target.value)}
                  placeholder="192.168.225.1"
                  className="qm-input w-full h-10 px-3 text-sm font-mono-num"
                />
              </div>
              <div className="sm:col-span-5 space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Subnet ({prefixToNetmask(prefix)})
                </label>
                <select
                  value={prefix}
                  onChange={(e) => setPrefix(Number(e.target.value))}
                  className="qm-input w-full h-10 px-3 text-xs font-mono-num"
                >
                  {PREFIX_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      /{p} ({prefixToNetmask(p)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {ipInput && ipStatus !== "ok" && (
              <div className="text-[11px] text-rose-500 dark:text-rose-400">
                {ipStatus === "private"
                  ? isVi
                    ? "IP phải thuộc dải mạng nội bộ (192.168.x.x, 10.x.x.x, hoặc 172.16–31.x.x)."
                    : "Address must be inside an RFC 1918 private subnet."
                  : ipStatus === "host"
                    ? isVi
                      ? "Không dùng địa chỉ mạng (.0) hoặc broadcast (.255)."
                      : "Cannot use network or broadcast address."
                    : isVi
                      ? "Định dạng địa chỉ IPv4 chưa hợp lệ."
                      : "Invalid IPv4 address format."}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {isVi ? "IP phổ biến:" : "Presets:"}
                </span>
                {QUICK_IPS.map((ip) => (
                  <button
                    key={ip}
                    type="button"
                    onClick={() => {
                      setIpInput(ip);
                      setPrefix(24);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-mono-num bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {ip}
                  </button>
                ))}
              </div>
              <Button
                size="sm"
                loading={savingIp}
                disabled={ipStatus !== "ok" || !ipDirty}
                onClick={() => setConfirmIpOpen(true)}
              >
                <Save className="w-3.5 h-3.5" />
                {isVi ? "Đổi IP & Khởi động lại" : "Apply IP & Reboot"}
              </Button>
            </div>
          </div>

          {/* Right: HTTP / HTTPS Web Ports */}
          <div className="lg:col-span-5 space-y-3 lg:border-l lg:border-[var(--border-subtle)] lg:pl-5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">HTTP Port</label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={httpPort}
                  onChange={(e) => setHttpPort(e.target.value)}
                  className="qm-input w-full h-10 px-3 text-sm font-mono-num"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">HTTPS Port</label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={httpsPort}
                  onChange={(e) => setHttpsPort(e.target.value)}
                  className="qm-input w-full h-10 px-3 text-sm font-mono-num"
                />
              </div>
            </div>

            {!portValid && (
              <div className="text-[11px] text-rose-500 dark:text-rose-400">
                {isVi
                  ? "Cổng phải từ 1–65535 và HTTP phải khác HTTPS."
                  : "Ports must be 1–65535 and distinct."}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setHttpPort("80");
                  setHttpsPort("443");
                }}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer underline-offset-2 hover:underline"
              >
                {isVi ? "Mặc định (80 / 443)" : "Default (80 / 443)"}
              </button>
              <Button
                variant="secondary"
                size="sm"
                loading={savingPort}
                disabled={!portValid || !portDirty}
                onClick={() => setConfirmPortOpen(true)}
              >
                <Save className="w-3.5 h-3.5" />
                {isVi ? "Lưu cổng Web" : "Save Ports"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm LAN IP Change Modal */}
      <Modal
        open={confirmIpOpen}
        onClose={() => setConfirmIpOpen(false)}
        title={isVi ? "Đổi IP vào Web & Khởi động lại modem?" : "Change LAN IP & Reboot?"}
        description={
          isVi
            ? `Modem sẽ đổi IP LAN sang ${ipInput.trim()}/${prefix} và tự khởi động lại (~1 phút). Sau đó bạn truy cập tại https://${ipInput.trim()}/`
            : `The modem will switch LAN IP to ${ipInput.trim()}/${prefix} and reboot (~1 min). Afterward open https://${ipInput.trim()}/`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmIpOpen(false)}>
              {isVi ? "Hủy" : "Cancel"}
            </Button>
            <Button variant="danger" loading={savingIp} onClick={applyLanIp}>
              <ShieldAlert className="w-3.5 h-3.5" />
              {isVi ? "Xác nhận đổi IP" : "Confirm Change"}
            </Button>
          </>
        }
      />

      {/* Confirm Web Port Change Modal */}
      <Modal
        open={confirmPortOpen}
        onClose={() => setConfirmPortOpen(false)}
        title={isVi ? "Đổi cổng truy cập Web?" : "Change Web Ports?"}
        description={
          isVi
            ? `Web server sẽ khởi động lại với HTTP ${httpNum} và HTTPS ${httpsNum}. Trang sẽ tự chuyển hướng sang cổng mới.`
            : `The web server will restart on HTTP ${httpNum} / HTTPS ${httpsNum} and redirect automatically.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmPortOpen(false)}>
              {isVi ? "Hủy" : "Cancel"}
            </Button>
            <Button loading={savingPort} onClick={applyWebPort}>
              {isVi ? "Áp dụng" : "Apply"}
            </Button>
          </>
        }
      />
    </Card>
  );
}
