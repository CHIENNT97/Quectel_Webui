import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { formatBytes } from "../lib/rf";
import { Badge, Button, Card, Modal } from "./ui";

interface UpdateInfoResp {
  success: boolean;
  repo?: string;
  current_version?: string;
  current_sha256?: string;
  free_mb?: number;
}

interface UpdateCheckResp extends UpdateInfoResp {
  latest_tag?: string;
  latest_name?: string;
  published_at?: string;
  release_notes?: string;
  asset_size?: number;
  download_url?: string;
  remote_sha256?: string;
  update_available?: boolean;
  error?: string;
  detail?: string;
}

interface UpdateStatusResp {
  success: boolean;
  running: boolean;
  phase: "idle" | "checking" | "downloading" | "verifying" | "installing" | "restarting" | "error" | string;
  progress_pct: number;
  downloaded_bytes: number;
  total_bytes: number;
  message: string;
  error: string;
  target_version: string;
  current_version: string;
}

export function UpdateCard() {
  const { lang } = useI18n();
  const toast = useToast();

  const [info, setInfo] = useState<UpdateInfoResp | null>(null);
  const [checkRes, setCheckRes] = useState<UpdateCheckResp | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkErr, setCheckErr] = useState<string | null>(null);

  const [updating, setUpdating] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [status, setStatus] = useState<UpdateStatusResp | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const mountedRef = useRef(true);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    apiFetch<UpdateInfoResp>(`${CGI.update}?action=info`, { timeoutMs: 8000 })
      .then((res) => {
        if (mountedRef.current && res.success) setInfo(res);
      })
      .catch(() => {});

    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCheck = useCallback(async () => {
    setChecking(true);
    setCheckErr(null);
    try {
      const res = await apiFetch<UpdateCheckResp>(`${CGI.update}?action=check`, {
        timeoutMs: 25000,
      });
      if (!mountedRef.current) return;
      if (res.current_version) setInfo(res);
      if (!res.success) {
        setCheckErr(
          res.detail ||
            (lang === "vi"
              ? "Không thể kiểm tra cập nhật từ GitHub. Hãy kiểm tra kết nối Internet của modem."
              : "Failed to check GitHub releases. Check modem Internet connectivity."),
        );
      } else {
        setCheckRes(res);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setCheckErr(
        err instanceof Error
          ? err.message
          : lang === "vi"
            ? "Lỗi kết nối khi kiểm tra cập nhật."
            : "Connection error while checking for updates.",
      );
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  }, [lang]);

  const waitForReconnect = useCallback(() => {
    setReconnecting(true);
    let attempts = 0;
    const probe = async () => {
      if (!mountedRef.current) return;
      attempts += 1;
      try {
        const res = await apiFetch<{ authenticated?: boolean }>(CGI.authCheck, {
          skipAuthRedirect: true,
          timeoutMs: 4000,
        });
        if (res && typeof res.authenticated === "boolean") {
          toast.success(
            lang === "vi"
              ? "Cập nhật thành công! Đang tải lại giao diện mới..."
              : "Update complete! Reloading new WebUI...",
          );
          window.setTimeout(() => window.location.reload(), 600);
          return;
        }
      } catch {
        /* still restarting */
      }
      if (attempts < 35 && mountedRef.current) {
        timerRef.current = window.setTimeout(probe, 1200);
      } else if (mountedRef.current) {
        setReconnecting(false);
        setUpdating(false);
        toast.info(
          lang === "vi"
            ? "Vui lòng nhấn F5 để tải lại trang."
            : "Please reload the page manually.",
        );
      }
    };
    timerRef.current = window.setTimeout(probe, 2200);
  }, [lang, toast]);

  const pollStatus = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(async () => {
      if (!mountedRef.current) return;
      try {
        const st = await apiFetch<UpdateStatusResp>(`${CGI.update}?action=status`, {
          timeoutMs: 8000,
        });
        if (!mountedRef.current) return;
        setStatus(st);

        if (st.phase === "restarting") {
          waitForReconnect();
          return;
        }
        if (st.phase === "error") {
          setUpdating(false);
          toast.error(st.error || (lang === "vi" ? "Cập nhật thất bại" : "Update failed"));
          return;
        }
        if (st.running) {
          pollStatus();
        } else {
          setUpdating(false);
        }
      } catch {
        // Connection dropped while restarting -> enter reconnect loop
        waitForReconnect();
      }
    }, 650);
  }, [lang, toast, waitForReconnect]);

  const startUpdate = async () => {
    setConfirmOpen(false);
    setUpdating(true);
    setReconnecting(false);
    setStatus({
      success: true,
      running: true,
      phase: "checking",
      progress_pct: 5,
      downloaded_bytes: 0,
      total_bytes: checkRes?.asset_size ?? 0,
      message: lang === "vi" ? "Đang khởi tạo cập nhật..." : "Starting update...",
      error: "",
      target_version: checkRes?.latest_tag ?? "",
      current_version: info?.current_version ?? "",
    });
    try {
      const res = await apiPost<{ success: boolean; error?: string }>(
        `${CGI.update}?action=apply`,
        { action: "apply" },
        { timeoutMs: 12000 },
      );
      if (!res.success) {
        setUpdating(false);
        toast.error(res.error || (lang === "vi" ? "Không thể bắt đầu cập nhật" : "Failed to start update"));
        return;
      }
      pollStatus();
    } catch (err) {
      setUpdating(false);
      toast.error(err instanceof Error ? err.message : "Update error");
    }
  };

  const repo = info?.repo || checkRes?.repo || "CHIENNT97/Quectel_Webui";
  const curVer = info?.current_version || "—";
  const curShaShort = info?.current_sha256 ? info.current_sha256.slice(0, 12) : "—";
  const freeMb = info?.free_mb;

  const formatDate = (iso?: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString(lang === "vi" ? "vi-VN" : "en-US");
    } catch {
      return iso;
    }
  };

  return (
    <Card className="p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CloudDownload className="w-5 h-5 text-[var(--accent-bright)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              {lang === "vi" ? "Cập nhật phần mềm trực tuyến (OTA)" : "Online Firmware / WebUI Update"}
            </h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {lang === "vi"
              ? "Tự động tải bản mới từ GitHub Releases, xác thực SHA-256 & ghi an toàn vào flash — giữ nguyên mật khẩu và cấu hình."
              : "Downloads the latest ARMv7 binary from GitHub Releases with SHA-256 verification while preserving all settings."}
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => void handleCheck()}
          loading={checking}
          disabled={updating}
        >
          <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
          {lang === "vi" ? "Kiểm tra bản mới" : "Check for Updates"}
        </Button>
      </div>

      {/* Current Version Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === "vi" ? "Phiên bản hiện tại" : "Current Version"}
          </div>
          <div className="mt-1 font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {curVer}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">SHA-256</div>
          <div className="mt-1 font-mono-num text-sm font-semibold text-[var(--text-secondary)]">
            {curShaShort}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <HardDrive className="w-3.5 h-3.5" />
            {lang === "vi" ? "Bộ nhớ /usrdata trống" : "Free /usrdata"}
          </div>
          <div className="mt-1 font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {freeMb !== undefined ? `${freeMb} MB` : "—"}
          </div>
        </div>
      </div>

      {/* Check Error */}
      {checkErr && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-400">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{checkErr}</span>
        </div>
      )}

      {/* Active Update Progress */}
      {(updating || reconnecting) && status && (
        <div className="rounded-2xl border border-cyan-500/35 bg-cyan-500/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="text-cyan-700 dark:text-cyan-300">
              {reconnecting
                ? lang === "vi"
                  ? "Đang khởi động lại dịch vụ & kết nối lại..."
                  : "Restarting service & reconnecting..."
                : status.message || status.phase}
            </span>
            <span className="font-mono-num text-[var(--text-primary)]">
              {status.progress_pct}%
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-black/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-bright)] transition-all duration-300"
              style={{ width: `${Math.max(5, Math.min(100, status.progress_pct))}%` }}
            />
          </div>
          {status.total_bytes > 0 && status.phase === "downloading" && (
            <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
              {formatBytes(status.downloaded_bytes)} / {formatBytes(status.total_bytes)}
            </div>
          )}
        </div>
      )}

      {/* Update Error */}
      {!updating && status?.phase === "error" && status.error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-400">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{status.error}</span>
        </div>
      )}

      {/* Check Result */}
      {checkRes && !updating && (
        <div
          className={`rounded-2xl border p-4 space-y-3.5 ${
            checkRes.update_available
              ? "border-cyan-500/40 bg-cyan-500/10"
              : "border-emerald-500/35 bg-emerald-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              {checkRes.update_available ? (
                <Badge tone="accent">
                  <CloudDownload className="w-3 h-3" />
                  {lang === "vi" ? "Có bản cập nhật mới" : "Update Available"}
                </Badge>
              ) : (
                <Badge tone="success">
                  <CheckCircle2 className="w-3 h-3" />
                  {lang === "vi" ? "Đã là bản mới nhất" : "Up to Date"}
                </Badge>
              )}
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {checkRes.latest_name || checkRes.latest_tag}
              </span>
            </div>

            <a
              href={`https://github.com/${repo}/releases`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] dark:text-[var(--accent-bright)] hover:underline"
            >
              GitHub Releases
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--text-secondary)]">
            <span>
              Tag: <strong className="font-mono-num text-[var(--text-primary)]">{checkRes.latest_tag}</strong>
            </span>
            {checkRes.asset_size ? (
              <span>
                {lang === "vi" ? "Dung lượng" : "Size"}:{" "}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {formatBytes(checkRes.asset_size)}
                </strong>
              </span>
            ) : null}
            <span>
              {lang === "vi" ? "Phát hành" : "Published"}:{" "}
              <strong className="text-[var(--text-primary)]">{formatDate(checkRes.published_at)}</strong>
            </span>
            {checkRes.remote_sha256 && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                SHA-256: <code className="font-mono-num">{checkRes.remote_sha256.slice(0, 12)}</code>
              </span>
            )}
          </div>

          {checkRes.release_notes && (
            <pre className="max-h-40 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)] whitespace-pre-wrap font-sans">
              {checkRes.release_notes}
            </pre>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              variant={checkRes.update_available ? "primary" : "secondary"}
              onClick={() => setConfirmOpen(true)}
              disabled={updating}
            >
              <CloudDownload className="w-4 h-4" />
              {checkRes.update_available
                ? lang === "vi"
                  ? "Cập nhật ngay"
                  : "Update Now"
                : lang === "vi"
                  ? "Cài lại bản này"
                  : "Reinstall Release"}
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={lang === "vi" ? "Xác nhận cập nhật WebUI" : "Confirm WebUI Update"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              {lang === "vi" ? "Hủy" : "Cancel"}
            </Button>
            <Button onClick={() => void startUpdate()}>
              <CloudDownload className="w-4 h-4" />
              {lang === "vi" ? "Bắt đầu cập nhật" : "Start Update"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-secondary)]">
          {lang === "vi"
            ? "Modem sẽ tải file thực thi mới từ GitHub, kiểm tra SHA-256 và tự khởi động lại dịch vụ WebUI trong khoảng 5 giây. Mạng 5G/4G và toàn bộ mật khẩu, cấu hình sẽ được giữ nguyên."
            : "The modem will download the new binary from GitHub, verify SHA-256, and restart the WebUI service (~5 seconds). Cellular data and all settings are preserved."}
        </p>
      </Modal>
    </Card>
  );
}
