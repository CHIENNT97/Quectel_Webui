import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from "lucide-react";

export type ToastTone = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ToastContextValue {
  toast: {
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    warning: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextToastId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((tone: ToastTone, title: string, description?: string) => {
    const id = nextToastId++;
    setItems((prev) => [...prev.slice(-3), { id, tone, title, description }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = {
    success: (title: string, description?: string) => push("success", title, description),
    error: (title: string, description?: string) => push("error", title, description),
    warning: (title: string, description?: string) => push("warning", title, description),
    info: (title: string, description?: string) => push("info", title, description),
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none"
      >
        {items.map((item) => {
          const Icon =
            item.tone === "success"
              ? CheckCircle2
              : item.tone === "error"
                ? XCircle
                : item.tone === "warning"
                  ? AlertTriangle
                  : Info;
          const color =
            item.tone === "success"
              ? "text-emerald-400 border-emerald-500/35"
              : item.tone === "error"
                ? "text-rose-400 border-rose-500/35"
                : item.tone === "warning"
                  ? "text-amber-400 border-amber-500/35"
                  : "text-cyan-400 border-cyan-500/35";
          return (
            <div
              key={item.id}
              className={`qm-fade pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-xl ${color}`}
              style={{
                background: "var(--bg-surface-strong)",
                boxShadow: "var(--shadow-popover)",
              }}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                  {item.title}
                </div>
                {item.description && (
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {item.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx.toast;
}
