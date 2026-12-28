import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light";
export type AccentId = "cyan" | "indigo" | "emerald" | "amber" | "blue";
export type BackgroundId = "5g" | "tet" | "christmas" | "vn" | "valentine" | "none";

export interface AccentPreset {
  id: AccentId;
  swatch: string;
  labelVi: string;
  labelEn: string;
}

export interface BackgroundPreset {
  id: BackgroundId;
  swatch: string;
  icon: string;
  labelVi: string;
  labelEn: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "cyan", swatch: "#06b6d4", labelVi: "Xanh Cyan", labelEn: "Cyan" },
  { id: "indigo", swatch: "#6366f1", labelVi: "Tím Indigo", labelEn: "Indigo" },
  { id: "emerald", swatch: "#10b981", labelVi: "Ngọc Lục Bảo", labelEn: "Emerald" },
  { id: "amber", swatch: "#f59e0b", labelVi: "Hổ Phách", labelEn: "Amber" },
  { id: "blue", swatch: "#3b82f6", labelVi: "Xanh Dương", labelEn: "Signal Blue" },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { id: "5g", swatch: "#06b6d4", icon: "📡", labelVi: "Công nghệ 5G", labelEn: "5G Tech" },
  { id: "tet", swatch: "#dc2626", icon: "🏮", labelVi: "Tết Nguyên Đán", labelEn: "Lunar New Year" },
  { id: "christmas", swatch: "#10b981", icon: "🎄", labelVi: "Giáng Sinh", labelEn: "Christmas" },
  { id: "vn", swatch: "#da251d", icon: "🇻🇳", labelVi: "Cờ Việt Nam", labelEn: "Vietnam Flag" },
  { id: "valentine", swatch: "#f43f5e", icon: "💖", labelVi: "Lễ Tình Yêu", labelEn: "Valentine's Day" },
  { id: "none", swatch: "#64748b", icon: "✨", labelVi: "Tối giản", labelEn: "Minimal" },
];

interface ThemeContextValue {
  mode: ThemeMode;
  accent: AccentId;
  background: BackgroundId;
  uiOpacity: number;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: AccentId) => void;
  setBackground: (bg: BackgroundId) => void;
  setUiOpacity: (pct: number) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialMode(): ThemeMode {
  try {
    return localStorage.getItem("qmv2_theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function readInitialAccent(): AccentId {
  try {
    const v = localStorage.getItem("qmv2_accent") as AccentId | null;
    if (v && ACCENT_PRESETS.some((p) => p.id === v)) return v;
  } catch {
    /* ignore */
  }
  return "cyan";
}

function readInitialBackground(): BackgroundId {
  try {
    const v = localStorage.getItem("qmv2_bg") as BackgroundId | null;
    if (v && BACKGROUND_PRESETS.some((p) => p.id === v)) return v;
  } catch {
    /* ignore */
  }
  return "5g";
}

function readInitialUiOpacity(): number {
  try {
    const raw = localStorage.getItem("qmv2_ui_opacity");
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 25 && n <= 100) return Math.round(n);
    }
  } catch {
    /* ignore */
  }
  return 78;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode);
  const [accent, setAccentState] = useState<AccentId>(readInitialAccent);
  const [background, setBackgroundState] = useState<BackgroundId>(readInitialBackground);
  const [uiOpacity, setUiOpacityState] = useState<number>(readInitialUiOpacity);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
    root.classList.toggle("light", mode === "light");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "light" ? "#f3f6fb" : "#070b14");
    try {
      localStorage.setItem("qmv2_theme", mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  useEffect(() => {
    document.documentElement.setAttribute("data-accent", accent);
    try {
      localStorage.setItem("qmv2_accent", accent);
    } catch {
      /* ignore */
    }
  }, [accent]);

  useEffect(() => {
    document.documentElement.setAttribute("data-bg", background);
    try {
      localStorage.setItem("qmv2_bg", background);
    } catch {
      /* ignore */
    }
  }, [background]);

  useEffect(() => {
    const clamped = Math.max(25, Math.min(100, Math.round(uiOpacity)));
    const a = clamped / 100;
    const root = document.documentElement;
    root.style.setProperty("--ui-opacity", a.toFixed(2));
    root.style.setProperty("--ui-hover-opacity", Math.min(1, a + 0.08).toFixed(2));
    root.style.setProperty("--ui-input-opacity", Math.min(1, a + 0.14).toFixed(2));
    root.style.setProperty("--ui-header-opacity", Math.min(1, a + 0.16).toFixed(2));
    try {
      localStorage.setItem("qmv2_ui_opacity", String(clamped));
    } catch {
      /* ignore */
    }
  }, [uiOpacity]);

  const setMode = (m: ThemeMode) => setModeState(m);
  const toggleMode = () => setModeState((prev) => (prev === "dark" ? "light" : "dark"));
  const setAccent = (a: AccentId) => setAccentState(a);
  const setBackground = (b: BackgroundId) => setBackgroundState(b);
  const setUiOpacity = (pct: number) =>
    setUiOpacityState(Math.max(25, Math.min(100, Math.round(pct))));

  return (
    <ThemeContext.Provider
      value={{
        mode,
        accent,
        background,
        uiOpacity,
        setMode,
        toggleMode,
        setAccent,
        setBackground,
        setUiOpacity,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
