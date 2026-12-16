import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light";
export type AccentId = "cyan" | "indigo" | "emerald" | "amber" | "blue";

export interface AccentPreset {
  id: AccentId;
  swatch: string;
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

interface ThemeContextValue {
  mode: ThemeMode;
  accent: AccentId;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: AccentId) => void;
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

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode);
  const [accent, setAccentState] = useState<AccentId>(readInitialAccent);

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

  const setMode = (m: ThemeMode) => setModeState(m);
  const toggleMode = () => setModeState((prev) => (prev === "dark" ? "light" : "dark"));
  const setAccent = (a: AccentId) => setAccentState(a);

  return (
    <ThemeContext.Provider value={{ mode, accent, setMode, toggleMode, setAccent }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
