import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { apiPost, CGI } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useAuth } from "../hooks/useAuth";
import { useRouter } from "../lib/router";
import { useToast } from "../lib/toast";
import { Button, Switch } from "./ui";

interface PasswordResponse {
  success: boolean;
  error?: string;
  detail?: string;
  retry_after?: number;
  attempts_remaining?: number;
}

export function PasswordChangeForm({
  target = "web",
  onDone,
}: {
  target?: "web" | "ssh";
  onDone?: () => void;
}) {
  const { lang } = useI18n();
  const { logout } = useAuth();
  const { navigate } = useRouter();
  const toast = useToast();

  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [enforceStrong, setEnforceStrong] = useState(true);
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const isVi = lang === "vi";
  const hasMinLen = newPwd.length >= 6;
  const hasStrong = /[A-Z]/.test(newPwd) && /[a-z]/.test(newPwd) && /\d/.test(newPwd);
  const matches = newPwd.length > 0 && newPwd === confirmPwd;

  const canSubmit =
    currentPwd.length > 0 &&
    hasMinLen &&
    (!enforceStrong || hasStrong) &&
    matches &&
    !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    setErrMsg(null);
    try {
      const endpoint = target === "ssh" ? CGI.authSshPassword : CGI.authPassword;
      const res = await apiPost<PasswordResponse>(
        endpoint,
        {
          current_password: currentPwd,
          new_password: newPwd,
          enforce_strong: enforceStrong,
        },
        { skipAuthRedirect: true, timeoutMs: 15000 },
      );

      if (res.success) {
        setCurrentPwd("");
        setNewPwd("");
        setConfirmPwd("");
        if (target === "web") {
          toast.success(
            isVi ? "Đổi mật khẩu Web thành công!" : "Web password updated!",
            isVi
              ? "Vui lòng đăng nhập lại bằng mật khẩu mới."
              : "Please sign in again with your new password.",
          );
          onDone?.();
          await logout();
          navigate("/login", true);
        } else {
          toast.success(
            isVi ? "Đổi mật khẩu SSH thành công!" : "SSH password updated!",
          );
          onDone?.();
        }
        return;
      }

      if (res.error === "invalid_password") {
        const left =
          typeof res.attempts_remaining === "number"
            ? isVi
              ? ` (Còn ${res.attempts_remaining} lần thử)`
              : ` (${res.attempts_remaining} attempts left)`
            : "";
        setErrMsg(
          (isVi ? "Mật khẩu hiện tại không đúng." : "Current password is incorrect.") + left,
        );
      } else if (res.error === "rate_limited") {
        setErrMsg(
          isVi
            ? `Thử sai quá nhiều lần. Vui lòng chờ ${res.retry_after ?? 60} giây.`
            : `Too many attempts. Please wait ${res.retry_after ?? 60}s.`,
        );
      } else if (res.error === "password_weak") {
        setErrMsg(
          isVi
            ? "Mật khẩu mới cần ít nhất 6 ký tự (và chữ hoa, chữ thường, số nếu bật chế độ mạnh)."
            : res.detail || "Password is too weak.",
        );
      } else {
        setErrMsg(res.detail || res.error || (isVi ? "Không thể đổi mật khẩu." : "Failed to update password."));
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : isVi ? "Lỗi kết nối." : "Connection error.");
    } finally {
      setBusy(false);
    }
  };

  const inputType = showPwd ? "text" : "password";

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {errMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      <div className="space-y-1">
        <label className="text-xs text-[var(--text-secondary)]">
          {isVi ? "Mật khẩu hiện tại" : "Current Password"}
        </label>
        <div className="relative">
          <input
            type={inputType}
            autoComplete="current-password"
            value={currentPwd}
            onChange={(e) => setCurrentPwd(e.target.value)}
            placeholder="••••••••"
            className="qm-input w-full h-10 px-3 pr-10 text-sm"
          />
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Toggle visibility"
          >
            {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs text-[var(--text-secondary)]">
          {isVi ? "Mật khẩu mới" : "New Password"}
        </label>
        <input
          type={inputType}
          autoComplete="new-password"
          value={newPwd}
          onChange={(e) => setNewPwd(e.target.value)}
          placeholder={isVi ? "Ít nhất 6 ký tự..." : "At least 6 characters..."}
          className="qm-input w-full h-10 px-3 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs text-[var(--text-secondary)]">
          {isVi ? "Nhập lại mật khẩu mới" : "Confirm New Password"}
        </label>
        <input
          type={inputType}
          autoComplete="new-password"
          value={confirmPwd}
          onChange={(e) => setConfirmPwd(e.target.value)}
          placeholder="••••••••"
          className="qm-input w-full h-10 px-3 text-sm"
        />
        {confirmPwd.length > 0 && !matches && (
          <div className="text-[11px] text-rose-500 dark:text-rose-400">
            {isVi ? "Mật khẩu nhập lại chưa khớp." : "Passwords do not match."}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-subtle)] px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)] dark:text-[var(--accent-bright)]" />
            {isVi ? "Yêu cầu mật khẩu mạnh" : "Enforce strong password"}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {isVi ? "Gồm chữ HOA, chữ thường và số" : "Requires uppercase, lowercase & number"}
          </div>
        </div>
        <Switch checked={enforceStrong} onChange={setEnforceStrong} />
      </div>

      {newPwd.length > 0 && (!hasMinLen || (enforceStrong && !hasStrong)) && (
        <div className="text-[11px] text-amber-600 dark:text-amber-400">
          {!hasMinLen
            ? isVi
              ? "• Cần tối thiểu 6 ký tự"
              : "• Minimum 6 characters required"
            : isVi
              ? "• Cần có đủ chữ HOA, chữ thường và chữ số (hoặc tắt công tắc ở trên)"
              : "• Include uppercase, lowercase, and a digit (or disable switch above)"}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        {onDone && (
          <Button variant="secondary" onClick={onDone} disabled={busy}>
            {isVi ? "Hủy" : "Cancel"}
          </Button>
        )}
        <Button type="submit" loading={busy} disabled={!canSubmit}>
          <KeyRound className="w-3.5 h-3.5" />
          {isVi ? "Đổi mật khẩu" : "Update Password"}
        </Button>
      </div>
    </form>
  );
}
