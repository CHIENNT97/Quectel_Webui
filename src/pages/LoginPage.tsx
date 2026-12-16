import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useI18n } from "../lib/i18n";
import { useRouter } from "../lib/router";
import { useToast } from "../lib/toast";
import { BrandMark, Button, Card, Switch, ThemeControls } from "../components/ui";

export function LoginPage() {
  const { t, lang } = useI18n();
  const { navigate } = useRouter();
  const {
    authenticated,
    setupRequired,
    rateLimited,
    retryAfter,
    attemptsRemaining,
    login,
    setup,
  } = useAuth();
  const toast = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [enforceStrong, setEnforceStrong] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(retryAfter);

  useEffect(() => {
    if (authenticated) {
      navigate("/dashboard", true);
    }
  }, [authenticated, navigate]);

  useEffect(() => {
    setCountdown(retryAfter);
  }, [retryAfter]);

  useEffect(() => {
    if (countdown <= 0) return;
    const id = window.setInterval(() => {
      setCountdown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || busy || countdown > 0) return;

    setErrorMsg(null);

    if (setupRequired) {
      if (password.length < 6) {
        setErrorMsg(
          lang === "vi"
            ? "Mật khẩu cần tối thiểu 6 ký tự."
            : "Password must be at least 6 characters.",
        );
        return;
      }
      if (password !== confirm) {
        setErrorMsg(
          lang === "vi"
            ? "Mật khẩu xác nhận không khớp."
            : "Confirmation password does not match.",
        );
        return;
      }
      setBusy(true);
      try {
        const res = await setup(password, confirm, enforceStrong);
        if (res.success) {
          toast.success(
            lang === "vi"
              ? "Đã tạo mật khẩu quản trị thành công"
              : "Admin password created successfully",
          );
          navigate("/dashboard", true);
        } else if (res.error === "password_weak") {
          setErrorMsg(
            lang === "vi"
              ? "Mật khẩu cần có chữ hoa, chữ thường và chữ số (tối thiểu 6 ký tự)."
              : "Password must include uppercase, lowercase, and a digit (min 6 chars).",
          );
        } else if (res.error === "password_mismatch") {
          setErrorMsg(
            lang === "vi"
              ? "Mật khẩu xác nhận không khớp."
              : "Confirmation password does not match.",
          );
        } else {
          setErrorMsg(res.detail || res.error || t("login.setupRequired"));
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t("login.setupRequired"));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const res = await login(password);
      if (res.success) {
        toast.success(t("login.welcome"));
        navigate("/dashboard", true);
      } else if (res.error === "rate_limited") {
        const secs = res.retry_after ?? 60;
        setCountdown(secs);
        setErrorMsg(t("login.rateLimited", { s: secs }));
      } else if (res.error === "setup_required") {
        setErrorMsg(null);
      } else {
        const left =
          typeof res.attempts_remaining === "number"
            ? ` ${t("login.attemptsLeft", { n: res.attempts_remaining })}`
            : "";
        setErrorMsg(`${t("login.invalid")}${left}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("login.invalid"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="h-16 px-4 sm:px-8 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("login.backPublic")}
        </button>
        <ThemeControls compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <Card className="qm-fade w-full max-w-md p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandMark size={48} />
            <h1 className="mt-4 text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {setupRequired
                ? lang === "vi"
                  ? "Thiết lập mật khẩu lần đầu"
                  : "Create Admin Password"
                : t("login.title")}
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] max-w-xs">
              {setupRequired
                ? lang === "vi"
                  ? "Tạo mật khẩu quản trị cho modem để bắt đầu sử dụng bảng điều khiển 5G/4G."
                  : "Set an admin password for this modem to unlock full 5G/4G controls."
                : t("login.subtitle")}
            </p>
          </div>

          {setupRequired && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 p-3.5 text-xs text-cyan-700 dark:text-cyan-300">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {lang === "vi"
                  ? "Cài đặt độc lập sẵn sàng! Hãy đặt mật khẩu quản trị mới (tối thiểu 6 ký tự)."
                  : "Standalone WebUI is ready! Choose a new admin password (minimum 6 characters)."}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-400">
              {errorMsg}
            </div>
          )}

          {!setupRequired && rateLimited && countdown > 0 && !errorMsg && (
            <div className="mt-5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-400">
              {t("login.rateLimited", { s: countdown })}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="qm-pwd"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {setupRequired
                  ? lang === "vi"
                    ? "Mật khẩu mới"
                    : "New Password"
                  : t("login.password")}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qm-pwd"
                  type={showPwd ? "text" : "password"}
                  autoFocus
                  autoComplete={setupRequired ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    setupRequired
                      ? lang === "vi"
                        ? "Tối thiểu 6 ký tự..."
                        : "At least 6 characters..."
                      : t("login.placeholder")
                  }
                  disabled={busy || countdown > 0}
                  className="qm-input w-full h-11 pl-10 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {!setupRequired && attemptsRemaining !== null && attemptsRemaining <= 3 && !errorMsg && (
                <div className="text-[11px] text-amber-400">
                  {t("login.attemptsLeft", { n: attemptsRemaining })}
                </div>
              )}
            </div>

            {setupRequired && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="qm-pwd-confirm"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    {lang === "vi" ? "Xác nhận mật khẩu" : "Confirm Password"}
                  </label>
                  <div className="relative">
                    <CheckCircle2 className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="qm-pwd-confirm"
                      type={showPwd ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder={
                        lang === "vi" ? "Nhập lại mật khẩu..." : "Re-enter password..."
                      }
                      disabled={busy}
                      className="qm-input w-full h-11 pl-10 pr-4 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-[var(--text-secondary)]">
                    {lang === "vi"
                      ? "Yêu cầu mật khẩu mạnh (Hoa + thường + số)"
                      : "Require strong password (A-Z, a-z, 0-9)"}
                  </span>
                  <Switch checked={enforceStrong} onChange={setEnforceStrong} />
                </div>
              </>
            )}

            <Button
              type="submit"
              size="lg"
              loading={busy}
              disabled={
                !password.trim() ||
                (setupRequired ? !confirm.trim() : countdown > 0)
              }
              className="w-full h-11"
            >
              {setupRequired
                ? lang === "vi"
                  ? "Lưu mật khẩu & Vào bảng điều khiển"
                  : "Save Password & Continue"
                : countdown > 0
                  ? `${t("login.submit")} (${countdown}s)`
                  : t("login.submit")}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
