import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2, Moon, Palette, Sun, X } from "lucide-react";
import { ACCENT_PRESETS, BACKGROUND_PRESETS, useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { qualityColorClass, type SignalQuality } from "../lib/rf";

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect
        width="64"
        height="64"
        rx="16"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeOpacity="0.45"
        strokeWidth="2.5"
      />
      <path
        d="M17 45V35M26 45V27M35 45V20M44 45V14"
        stroke="var(--accent-bright)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="44" cy="14" r="3.5" fill="var(--accent-bright)" />
    </svg>
  );
}

export function Card({
  children,
  className = "",
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={`qm-card ${interactive ? "qm-card-interactive" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "accent" | "success" | "warning" | "danger" | "info" | "neutral";
  className?: string;
}) {
  const styles: Record<string, string> = {
    accent: "bg-[var(--accent-soft)] text-[var(--accent)] dark:text-[var(--accent-bright)] border-[var(--accent-ring)]",
    success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
    danger: "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
    info: "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30",
    neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}) {
  const sizeCls =
    size === "sm"
      ? "px-3 py-1.5 text-xs gap-1.5"
      : size === "lg"
        ? "px-5 py-2.5 text-sm gap-2"
        : "px-3.5 py-2 text-sm gap-2";

  const varCls =
    variant === "primary"
      ? "qm-btn-primary"
      : variant === "secondary"
        ? "qm-btn-secondary"
        : variant === "danger"
          ? "bg-rose-500/15 text-rose-400 border border-rose-500/35 hover:bg-rose-500/25 font-medium rounded-[0.625rem] transition-colors"
          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[0.625rem] transition-colors";

  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none ${sizeCls} ${varCls} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
        checked
          ? "bg-[var(--accent)] border-transparent"
          : "bg-[var(--bg-subtle)] border-[var(--border-strong)]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function SignalBar({
  label,
  value,
  unit,
  percent,
  quality,
  qualityText,
}: {
  label: string;
  value: number | null;
  unit: string;
  percent: number;
  quality: SignalQuality;
  qualityText: string;
}) {
  const c = qualityColorClass(quality);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
            {value !== null ? `${value} ${unit}` : "—"}
          </span>
          <span className={`text-[11px] font-medium ${c.text}`}>{qualityText}</span>
        </div>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${c.bar}`}
          style={{ width: `${value !== null ? percent : 0}%` }}
        />
      </div>
    </div>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-[var(--bg-subtle)] ${className}`} />;
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="qm-fade w-full max-w-md rounded-2xl border border-[var(--border-strong)] p-5"
        style={{
          background: "var(--bg-surface-strong)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            {description && (
              <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-5 flex items-center justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function ThemeControls({ compact = false }: { compact?: boolean }) {
  const {
    mode,
    toggleMode,
    accent,
    setAccent,
    background,
    setBackground,
    uiOpacity,
    setUiOpacity,
  } = useTheme();
  const { lang, toggleLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div className="flex items-center gap-1.5">
      {/* VI / EN Pill */}
      <button
        type="button"
        onClick={toggleLang}
        title={t("theme.language")}
        className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition-colors"
      >
        <span className={lang === "vi" ? "text-[var(--accent-bright)]" : "text-[var(--text-muted)]"}>
          VI
        </span>
        <span className="text-[var(--text-muted)]">/</span>
        <span className={lang === "en" ? "text-[var(--accent-bright)]" : "text-[var(--text-muted)]"}>
          EN
        </span>
      </button>

      {/* Accent Popover */}
      <div className="relative" ref={popRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title={t("theme.accent")}
          className="h-8 px-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <span
            className="w-3.5 h-3.5 rounded-full ring-2 ring-white/15"
            style={{ background: "var(--accent)" }}
          />
          {!compact && <Palette className="w-3.5 h-3.5 text-[var(--text-secondary)]" />}
        </button>

        {open && (
          <div
            className="qm-fade absolute right-0 mt-2 w-56 rounded-xl border border-[var(--border-strong)] p-2 z-50 max-h-[80vh] overflow-y-auto"
            style={{
              background: "var(--bg-surface-strong)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("theme.background")}
            </div>
            <div className="mt-1 space-y-0.5">
              {BACKGROUND_PRESETS.map((b) => {
                const active = b.id === background;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setBackground(b.id);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-sm leading-none" aria-hidden="true">
                        {b.icon}
                      </span>
                      {lang === "vi" ? b.labelVi : b.labelEn}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--accent-bright)]" />}
                  </button>
                );
              })}
            </div>

            <div className="my-2 border-t border-[var(--border-subtle)]" />

            <div className="px-2 py-1">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span>{t("theme.uiOpacity")}</span>
                <span className="font-mono-num text-[var(--accent-bright)]">{uiOpacity}%</span>
              </div>
              <input
                type="range"
                min={25}
                max={100}
                step={5}
                value={uiOpacity}
                onChange={(e) => setUiOpacity(Number(e.target.value))}
                aria-label={t("theme.uiOpacity")}
                className="w-full mt-1.5 h-1.5 rounded-lg cursor-pointer accent-[var(--accent)]"
              />
              <div className="mt-1.5 flex items-center justify-between gap-1">
                {[35, 65, 80, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setUiOpacity(v)}
                    className={`flex-1 py-0.5 rounded text-[10px] font-mono-num cursor-pointer transition-colors ${
                      uiOpacity === v
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold"
                        : "bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {v}%
                  </button>
                ))}
              </div>
            </div>

            <div className="my-2 border-t border-[var(--border-subtle)]" />

            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("theme.accent")}
            </div>
            <div className="mt-1 space-y-0.5">
              {ACCENT_PRESETS.map((p) => {
                const active = p.id === accent;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setAccent(p.id);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ backgroundColor: p.swatch }}
                      />
                      {lang === "vi" ? p.labelVi : p.labelEn}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--accent-bright)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Dark / Light toggle */}
      <button
        type="button"
        onClick={toggleMode}
        title={mode === "dark" ? t("theme.light") : t("theme.dark")}
        className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors"
      >
        {mode === "dark" ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-indigo-500" />}
      </button>
    </div>
  );
}
