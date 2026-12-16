import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CloudDownload,
  Copy,
  FileText,
  Gauge,
  Info,
  KeyRound,
  Play,
  RefreshCw,
  Send,
  Terminal,
  Trash2,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { bytesPerSecToMbps, formatBytes } from "../lib/rf";
import type {
  AboutDeviceResponse,
  LogEntry,
  LogsResponse,
  SpeedtestFinalResult,
  SpeedtestServerEntry,
  SpeedtestStatusResponse,
} from "../types/api";
import { Badge, Button, Card, Modal, SectionHeader, Skeleton } from "../components/ui";
import { PasswordChangeForm } from "../components/PasswordForm";
import { UpdateCard } from "../components/UpdateCard";

const QUICK_AT = [
  "ATI",
  "AT+CSQ",
  'AT+QENG="servingcell"',
  "AT+QCAINFO",
  "AT+QTEMP",
  "AT+CGDCONT?",
  'AT+QNWPREFCFG="mode_pref"',
];

interface AtLine {
  id: number;
  cmd: string;
  out: string;
  ok: boolean;
  time: string;
}

export function ToolsPage({ embedded = false }: { embedded?: boolean }) {
  const { t, lang } = useI18n();
  const toast = useToast();

  const [tab, setTab] = useState<"speed" | "at" | "logs" | "password" | "update" | "about">("speed");

  // --- Speedtest ---
  const [stAvailable, setStAvailable] = useState<boolean | null>(null);
  const [stServers, setStServers] = useState<SpeedtestServerEntry[]>([]);
  const [stServerId, setStServerId] = useState<string>("");
  const [stLoadingServers, setStLoadingServers] = useState(false);
  const [stPhase, setStPhase] = useState<"idle" | "initializing" | "ping" | "download" | "upload" | "complete" | "error">("idle");
  const [stProgress, setStProgress] = useState(0);
  const [stLiveMbps, setStLiveMbps] = useState<number | null>(null);
  const [stResult, setStResult] = useState<SpeedtestFinalResult | null>(null);
  const [stError, setStError] = useState<string | null>(null);
  const stTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  // --- AT Terminal ---
  const [atInput, setAtInput] = useState("");
  const [atBusy, setAtBusy] = useState(false);
  const [atLines, setAtLines] = useState<AtLine[]>([]);
  const atEndRef = useRef<HTMLDivElement>(null);

  // --- Logs ---
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const [logComponents, setLogComponents] = useState<string[]>([]);
  const [logLevel, setLogLevel] = useState<string>("all");
  const [logComp, setLogComp] = useState<string>("all");
  const [logLines, setLogLines] = useState<number>(100);
  const [logSearch, setLogSearch] = useState("");
  const [logLoading, setLogLoading] = useState(false);
  const [clearLogsOpen, setClearLogsOpen] = useState(false);

  // --- About ---
  const [about, setAbout] = useState<AboutDeviceResponse | null>(null);
  const [aboutLoading, setAboutLoading] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (stTimerRef.current !== null) window.clearTimeout(stTimerRef.current);
    };
  }, []);

  // Speedtest check on mount
  useEffect(() => {
    apiFetch<{ available: boolean }>(CGI.speedtestCheck)
      .then((res) => {
        if (mountedRef.current) setStAvailable(Boolean(res.available));
      })
      .catch(() => {
        if (mountedRef.current) setStAvailable(false);
      });
  }, []);

  // Self-scheduling sequential poll for Speedtest (safe for single-core modem CPU)
  const scheduleSpeedtestPoll = useCallback(() => {
    if (stTimerRef.current !== null) window.clearTimeout(stTimerRef.current);
    stTimerRef.current = window.setTimeout(async () => {
      if (!mountedRef.current) return;
      try {
        const res = await apiFetch<SpeedtestStatusResponse>(CGI.speedtestStatus, {
          timeoutMs: 12000,
        });
        if (!mountedRef.current) return;

        if (res.status === "running") {
          const p = (res.phase || "initializing") as typeof stPhase;
          setStPhase(p);
          const pr = res.progress;
          if (pr?.type === "ping" && pr.ping) {
            setStProgress(pr.ping.progress || 0);
            setStLiveMbps(null);
          } else if (pr?.type === "download" && pr.download) {
            setStProgress(pr.download.progress || 0);
            setStLiveMbps(bytesPerSecToMbps(pr.download.bandwidth));
          } else if (pr?.type === "upload" && pr.upload) {
            setStProgress(pr.upload.progress || 0);
            setStLiveMbps(bytesPerSecToMbps(pr.upload.bandwidth));
          }
          scheduleSpeedtestPoll();
        } else if (res.status === "complete") {
          setStPhase("complete");
          setStProgress(1);
          setStLiveMbps(null);
          setStResult(res.result ?? null);
        } else if (res.status === "error") {
          setStPhase("error");
          setStError(res.detail || res.error || "Speedtest error");
        } else {
          setStPhase("idle");
        }
      } catch {
        // Retry sequentially on transient busy modem
        if (mountedRef.current) scheduleSpeedtestPoll();
      }
    }, 1000);
  }, []);

  const loadServers = async () => {
    setStLoadingServers(true);
    try {
      const res = await apiFetch<{
        success: boolean;
        servers?: SpeedtestServerEntry[];
      }>(CGI.speedtestServers, { timeoutMs: 20000 });
      if (res.success && res.servers) {
        setStServers(res.servers);
      } else {
        toast.error("Failed to fetch server list");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fetch servers");
    } finally {
      setStLoadingServers(false);
    }
  };

  const startSpeedtest = async () => {
    setStError(null);
    setStResult(null);
    setStProgress(0);
    setStLiveMbps(null);
    setStPhase("initializing");
    try {
      const body = stServerId ? { server_id: Number(stServerId) } : {};
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.speedtestStart,
        body,
      );
      if (!res.success && res.error !== "already_running") {
        setStPhase("error");
        setStError(res.detail || res.error || "Cannot start speedtest");
        return;
      }
      scheduleSpeedtestPoll();
    } catch (err) {
      setStPhase("error");
      setStError(err instanceof Error ? err.message : "Cannot start speedtest");
    }
  };

  // --- AT Command ---
  const sendAt = async (cmdRaw: string) => {
    const command = cmdRaw.trim();
    if (!command || atBusy) return;
    setAtBusy(true);
    const now = new Date().toLocaleTimeString("en-GB", { hour12: false });
    try {
      const res = await apiPost<{
        success: boolean;
        response?: string;
        error?: string;
        detail?: string;
      }>(CGI.atCommand, { command }, { timeoutMs: 20000 });
      setAtLines((prev) => [
        ...prev.slice(-60),
        {
          id: Date.now() + Math.random(),
          cmd: command,
          out: res.success ? res.response || "OK" : res.detail || res.error || "ERROR",
          ok: Boolean(res.success),
          time: now,
        },
      ]);
      setAtInput("");
      window.setTimeout(() => atEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      setAtLines((prev) => [
        ...prev.slice(-60),
        {
          id: Date.now() + Math.random(),
          cmd: command,
          out: err instanceof Error ? err.message : "Request failed",
          ok: false,
          time: now,
        },
      ]);
    } finally {
      setAtBusy(false);
    }
  };

  // --- Logs ---
  const loadLogs = useCallback(async () => {
    setLogLoading(true);
    try {
      const qs = new URLSearchParams({ lines: String(logLines) });
      if (logComp !== "all") qs.set("component", logComp);
      if (logSearch.trim()) qs.set("search", logSearch.trim());
      const res = await apiFetch<LogsResponse>(`${CGI.logs}?${qs.toString()}`);
      if (res.success) {
        setLogEntries(res.entries ?? []);
        setLogComponents(res.available_components ?? []);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLogLoading(false);
    }
  }, [logLines, logComp, logSearch, toast]);

  const clearLogs = async () => {
    try {
      await apiPost(CGI.logs, { action: "clear" });
      setClearLogsOpen(false);
      await loadLogs();
      toast.success(t("app.clear"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Clear logs failed");
    }
  };

  // --- About ---
  const loadAbout = useCallback(async () => {
    setAboutLoading(true);
    try {
      const res = await apiFetch<AboutDeviceResponse>(CGI.about);
      setAbout(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load device info");
    } finally {
      setAboutLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (tab === "logs") void loadLogs();
    if (tab === "about" && !about) void loadAbout();
  }, [tab, loadLogs, loadAbout, about]);

  const copyText = (val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).then(() => toast.success(t("app.copied"))).catch(() => {});
  };

  const stRunning =
    stPhase === "initializing" ||
    stPhase === "ping" ||
    stPhase === "download" ||
    stPhase === "upload";

  const filteredLogs = logEntries.filter((e) => logLevel === "all" || e.level === logLevel);

  return (
    <div className="qm-fade space-y-5">
      {!embedded && <SectionHeader title={t("tools.title")} subtitle={t("tools.subtitle")} />}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 w-fit">
        {[
          { id: "speed" as const, label: t("tools.tabSpeed"), icon: Gauge },
          { id: "at" as const, label: t("tools.tabAt"), icon: Terminal },
          { id: "logs" as const, label: t("tools.tabLogs"), icon: FileText },
          {
            id: "password" as const,
            label: lang === "vi" ? "Đổi mật khẩu" : "Passwords",
            icon: KeyRound,
          },
          {
            id: "update" as const,
            label: lang === "vi" ? "Cập nhật" : "Update",
            icon: CloudDownload,
          },
          { id: "about" as const, label: t("tools.tabAbout"), icon: Info },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                active
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Speedtest */}
      {tab === "speed" && (
        <Card className="p-6 space-y-5">
          {stAvailable === false ? (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
              {t("speed.unavailable")}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[220px] space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">
                    {t("speed.server")}
                  </label>
                  <select
                    value={stServerId}
                    onChange={(e) => setStServerId(e.target.value)}
                    disabled={stRunning}
                    className="qm-input w-full h-10 px-3 text-xs"
                  >
                    <option value="">{t("speed.autoServer")}</option>
                    {stServers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.location} ({s.country})
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  variant="secondary"
                  loading={stLoadingServers}
                  disabled={stRunning}
                  onClick={loadServers}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t("speed.loadServers")}
                </Button>
                <Button loading={stRunning} onClick={startSpeedtest}>
                  <Play className="w-4 h-4" />
                  {stRunning ? t("speed.running") : t("speed.start")}
                </Button>
              </div>

              {stRunning && (
                <div className="rounded-2xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-semibold text-[var(--accent-bright)]">
                      {stPhase === "initializing"
                        ? t("speed.phaseInit")
                        : stPhase === "ping"
                          ? t("speed.phasePing")
                          : stPhase === "download"
                            ? t("speed.phaseDown")
                            : t("speed.phaseUp")}
                    </span>
                    <span className="font-mono-num text-base font-bold text-[var(--text-primary)]">
                      {stLiveMbps !== null ? `${stLiveMbps.toFixed(1)} Mbps` : `${Math.round(stProgress * 100)}%`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent-bright)] transition-all duration-300"
                      style={{ width: `${Math.max(6, Math.round(stProgress * 100))}%` }}
                    />
                  </div>
                </div>
              )}

              {stError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-300">
                  {stError}
                </div>
              )}

              {stResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                      <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                        <ArrowDownToLine className="w-4 h-4" />
                        {t("dash.download")}
                      </div>
                      <div className="mt-2 font-mono-num text-3xl font-bold text-[var(--text-primary)]">
                        {bytesPerSecToMbps(stResult.download.bandwidth).toFixed(1)}
                        <span className="text-sm font-normal text-[var(--text-muted)] ml-1">
                          Mbps
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono-num text-[var(--text-muted)]">
                        {formatBytes(stResult.download.bytes)}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                      <div className="flex items-center gap-1.5 text-xs text-cyan-400 font-medium">
                        <ArrowUpFromLine className="w-4 h-4" />
                        {t("dash.upload")}
                      </div>
                      <div className="mt-2 font-mono-num text-3xl font-bold text-[var(--text-primary)]">
                        {bytesPerSecToMbps(stResult.upload.bandwidth).toFixed(1)}
                        <span className="text-sm font-normal text-[var(--text-muted)] ml-1">
                          Mbps
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono-num text-[var(--text-muted)]">
                        {formatBytes(stResult.upload.bytes)}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                      <div className="text-xs text-amber-400 font-medium">Ping / Jitter</div>
                      <div className="mt-2 font-mono-num text-3xl font-bold text-[var(--text-primary)]">
                        {stResult.ping.latency.toFixed(1)}
                        <span className="text-sm font-normal text-[var(--text-muted)] ml-1">
                          ms
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono-num text-[var(--text-muted)]">
                        Jitter {stResult.ping.jitter.toFixed(1)} ms
                        {stResult.packetLoss !== undefined
                          ? ` • Loss ${stResult.packetLoss.toFixed(1)}%`
                          : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] px-1">
                    <span>
                      ISP: <strong className="text-[var(--text-primary)]">{stResult.isp}</strong>
                    </span>
                    <span>
                      Server:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {stResult.server.name} ({stResult.server.location})
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* TAB 2: AT Terminal */}
      {tab === "at" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[var(--text-muted)] mr-1">{t("at.presets")}</span>
              {QUICK_AT.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={atBusy}
                  onClick={() => void sendAt(cmd)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-mono-num bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {cmd}
                </button>
              ))}
            </div>
            {atLines.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setAtLines([])}>
                <Trash2 className="w-3.5 h-3.5" />
                {t("app.clear")}
              </Button>
            )}
          </div>

          <div
            className="rounded-xl border border-[var(--border-subtle)] p-4 h-80 overflow-y-auto font-mono-num text-xs space-y-3"
            style={{ background: "var(--bg-input)" }}
          >
            {atLines.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-center">
                {t("at.empty")}
              </div>
            ) : (
              atLines.map((line) => (
                <div key={line.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[var(--accent-bright)]">
                    <span>&gt; {line.cmd}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">{line.time}</span>
                  </div>
                  <pre
                    className={`whitespace-pre-wrap break-all m-0 leading-relaxed ${
                      line.ok ? "text-[var(--text-primary)]" : "text-rose-400"
                    }`}
                  >
                    {line.out}
                  </pre>
                </div>
              ))
            )}
            <div ref={atEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendAt(atInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={atInput}
              onChange={(e) => setAtInput(e.target.value)}
              placeholder={t("at.placeholder")}
              className="qm-input flex-1 h-10 px-3.5 text-xs sm:text-sm font-mono-num"
            />
            <Button type="submit" loading={atBusy} disabled={!atInput.trim()}>
              <Send className="w-4 h-4" />
              {t("at.send")}
            </Button>
          </form>
        </Card>
      )}

      {/* TAB 3: System Logs */}
      {tab === "logs" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value)}
              className="qm-input h-9 px-3 text-xs"
            >
              <option value="all">{t("logs.level")}: {t("logs.all")}</option>
              <option value="ERROR">ERROR</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
              <option value="DEBUG">DEBUG</option>
            </select>

            <select
              value={logComp}
              onChange={(e) => setLogComp(e.target.value)}
              className="qm-input h-9 px-3 text-xs"
            >
              <option value="all">{t("logs.component")}: {t("logs.all")}</option>
              {logComponents.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={logLines}
              onChange={(e) => setLogLines(Number(e.target.value))}
              className="qm-input h-9 px-3 text-xs font-mono-num"
            >
              {[50, 100, 200, 500].map((n) => (
                <option key={n} value={n}>
                  {n} {t("logs.lines")}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder={t("app.search")}
              className="qm-input flex-1 min-w-[160px] h-9 px-3 text-xs"
            />

            <Button variant="secondary" size="sm" loading={logLoading} onClick={() => void loadLogs()}>
              <RefreshCw className="w-3.5 h-3.5" />
              {t("app.refresh")}
            </Button>
            <Button variant="danger" size="sm" onClick={() => setClearLogsOpen(true)}>
              <Trash2 className="w-3.5 h-3.5" />
              {t("app.clear")}
            </Button>
          </div>

          <div
            className="rounded-xl border border-[var(--border-subtle)] p-3 h-[420px] overflow-y-auto font-mono-num text-[11px] space-y-1"
            style={{ background: "var(--bg-input)" }}
          >
            {filteredLogs.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--text-muted)]">
                {logLoading ? t("app.loading") : t("app.none")}
              </div>
            ) : (
              filteredLogs.map((entry, idx) => {
                const lvlCls =
                  entry.level === "ERROR"
                    ? "text-rose-400"
                    : entry.level === "WARN"
                      ? "text-amber-400"
                      : entry.level === "DEBUG"
                        ? "text-slate-400"
                        : "text-cyan-400";
                return (
                  <div key={idx} className="leading-relaxed break-words">
                    <span className="text-[var(--text-muted)] mr-2">{entry.timestamp}</span>
                    <span className={`font-bold mr-2 ${lvlCls}`}>[{entry.level}]</span>
                    <span className="text-indigo-400 mr-2">{entry.component}:</span>
                    <span className="text-[var(--text-primary)]">{entry.message}</span>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      )}

      {/* TAB 4: Passwords (Web & SSH) */}
      {tab === "password" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === "vi" ? "Mật khẩu đăng nhập Web" : "Web Console Password"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {lang === "vi"
                  ? "Thay đổi mật khẩu truy cập trang quản trị này (sẽ tự đăng xuất sau khi đổi)."
                  : "Change the login password for this web interface (signs you out on save)."}
              </p>
            </div>
            <PasswordChangeForm target="web" />
          </Card>

          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === "vi" ? "Mật khẩu SSH (root)" : "SSH Password (root)"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {lang === "vi"
                  ? "Thay đổi mật khẩu đăng nhập SSH / Terminal hệ thống của modem."
                  : "Change the root password used for SSH and system console access."}
              </p>
            </div>
            <PasswordChangeForm target="ssh" />
          </Card>
        </div>
      )}

      {/* TAB 4.5: OTA Update */}
      {tab === "update" && <UpdateCard />}

      {/* TAB 5: About Device */}
      {tab === "about" && (
        <div className="space-y-4">
          {aboutLoading && !about ? (
            <Skeleton className="h-64" />
          ) : about ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("about.hardware")}
                </h2>
                <div className="space-y-2 text-xs">
                  {[
                    ["Manufacturer", about.device.manufacturer],
                    ["Model", about.device.model],
                    ["Firmware", about.device.firmware],
                    ["Build Date", about.device.build_date],
                    ["IMEI", about.device.imei],
                    ["3GPP LTE", about["3gpp_release"]?.lte],
                    ["3GPP NR5G", about["3gpp_release"]?.nr5g],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)] last:border-0"
                    >
                      <span className="text-[var(--text-muted)]">{k}</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-num text-[var(--text-primary)] truncate">
                          {v || "—"}
                        </span>
                        {v && (
                          <button
                            type="button"
                            onClick={() => copyText(v)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-bright)] cursor-pointer"
                            title={t("app.copy")}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("about.network")} &amp; {t("about.system")}
                </h2>
                <div className="space-y-2 text-xs">
                  {[
                    ["Hostname", about.system.hostname],
                    ["Device IP", about.network.device_ip],
                    ["LAN Gateway", about.network.lan_gateway],
                    ["WAN IPv4", about.network.wan_ipv4],
                    ["Public IPv4", about.network.public_ipv4],
                    ["WAN IPv6", about.network.wan_ipv6],
                    ["Kernel", about.system.kernel_version],
                    ["OS", about.system.openwrt_version],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)] last:border-0"
                    >
                      <span className="text-[var(--text-muted)] shrink-0">{k}</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-num text-[var(--text-primary)] truncate">
                          {v || "—"}
                        </span>
                        {v && (
                          <button
                            type="button"
                            onClick={() => copyText(v)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-bright)] cursor-pointer"
                            title={t("app.copy")}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          ) : null}
        </div>
      )}

      <Modal
        open={clearLogsOpen}
        onClose={() => setClearLogsOpen(false)}
        title={t("app.clear")}
        description={t("logs.clearConfirm")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setClearLogsOpen(false)}>
              {t("app.cancel")}
            </Button>
            <Button variant="danger" onClick={clearLogs}>
              {t("app.confirm")}
            </Button>
          </>
        }
      />
    </div>
  );
}
