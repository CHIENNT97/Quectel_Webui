// ============================================================================
// RF Signal Normalization, 3GPP Quality Tiers & Formatters
// ============================================================================

export type SignalMetric = "rsrp" | "rsrq" | "sinr" | "rssi";
export type SignalQuality = "excellent" | "good" | "fair" | "poor" | "bad" | "none";

const RANGES: Record<SignalMetric, { min: number; max: number }> = {
  rsrp: { min: -156, max: -31 },
  rsrq: { min: -43, max: 20 },
  sinr: { min: -23, max: 40 },
  rssi: { min: -120, max: -25 },
};

export interface Thresholds {
  excellent: number;
  good: number;
  fair: number;
  poor: number;
  floor: number;
  ceil: number;
  metric: SignalMetric;
}

export const RSRP_THRESHOLDS: Thresholds = {
  excellent: -80,
  good: -100,
  fair: -110,
  poor: -120,
  floor: -140,
  ceil: -60,
  metric: "rsrp",
};

export const RSRQ_THRESHOLDS: Thresholds = {
  excellent: -5,
  good: -10,
  fair: -15,
  poor: -18,
  floor: -20,
  ceil: -3,
  metric: "rsrq",
};

export const SINR_THRESHOLDS: Thresholds = {
  excellent: 20,
  good: 13,
  fair: 0,
  poor: -10,
  floor: -20,
  ceil: 30,
  metric: "sinr",
};

export function normalizeMetric(
  value: number | null | undefined,
  metric: SignalMetric,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const { min, max } = RANGES[metric];
  if (value < min || value > max) return null;
  return value;
}

export function getSignalQuality(
  value: number | null | undefined,
  th: Thresholds,
): SignalQuality {
  const v = normalizeMetric(value, th.metric);
  if (v === null) return "none";
  if (v >= th.excellent) return "excellent";
  if (v >= th.good) return "good";
  if (v >= th.fair) return "fair";
  if (v >= th.poor) return "poor";
  return "bad";
}

export function signalPercent(
  value: number | null | undefined,
  th: Thresholds,
): number {
  const v = normalizeMetric(value, th.metric);
  if (v === null) return 0;
  const pct = ((v - th.floor) / (th.ceil - th.floor)) * 100;
  return Math.max(4, Math.min(100, Math.round(pct)));
}

export function qualityColorClass(q: SignalQuality): {
  text: string;
  bar: string;
  bg: string;
  dot: string;
} {
  switch (q) {
    case "excellent":
      return {
        text: "text-emerald-600 dark:text-emerald-400",
        bar: "bg-emerald-500 dark:bg-emerald-400",
        bg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
        dot: "bg-emerald-500 dark:bg-emerald-400",
      };
    case "good":
      return {
        text: "text-cyan-700 dark:text-cyan-400",
        bar: "bg-cyan-500 dark:bg-cyan-400",
        bg: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30",
        dot: "bg-cyan-500 dark:bg-cyan-400",
      };
    case "fair":
      return {
        text: "text-amber-700 dark:text-amber-400",
        bar: "bg-amber-500 dark:bg-amber-400",
        bg: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
        dot: "bg-amber-500 dark:bg-amber-400",
      };
    case "poor":
      return {
        text: "text-orange-700 dark:text-orange-400",
        bar: "bg-orange-500 dark:bg-orange-400",
        bg: "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30",
        dot: "bg-orange-500 dark:bg-orange-400",
      };
    case "bad":
      return {
        text: "text-rose-700 dark:text-rose-400",
        bar: "bg-rose-500",
        bg: "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
        dot: "bg-rose-500",
      };
    default:
      return {
        text: "text-[var(--text-muted)]",
        bar: "bg-slate-400/50 dark:bg-slate-600/50",
        bg: "bg-slate-500/10 text-[var(--text-muted)] border-slate-500/20",
        dot: "bg-slate-500",
      };
  }
}

export function cleanCarrierName(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const parts = trimmed.split(" ");
  if (parts.length >= 2 && parts.length % 2 === 0) {
    const half = parts.length / 2;
    const first = parts.slice(0, half).join(" ");
    const second = parts.slice(half).join(" ");
    if (first.toLowerCase() === second.toLowerCase()) return first;
  }
  return trimmed;
}

export function bestAntenna(arr: (number | null)[] | undefined, metric: SignalMetric): number | null {
  if (!arr || arr.length === 0) return null;
  let best: number | null = null;
  for (const raw of arr) {
    const v = normalizeMetric(raw, metric);
    if (v !== null && (best === null || v > best)) {
      best = v;
    }
  }
  return best;
}

export function calcLteDistanceKm(ta: number | null | undefined): number | null {
  if (!ta || ta <= 0 || ta > 1282) return null;
  const nta = 16 * ta;
  const ts = 1 / 30_720_000;
  return (3e8 * nta * ts) / 2 / 1000;
}

export function calcNrDistanceKm(nta: number | null | undefined): number | null {
  if (!nta || nta <= 0) return null;
  const tc = 1 / (480_000 * 4096);
  return (3e8 * nta * tc) / 2 / 1000;
}

export function formatDistance(km: number | null): string {
  if (km === null) return "—";
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(2)} km`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${(bytes / 1_024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatUptime(sec: number | null | undefined, lang: "vi" | "en" = "vi"): string {
  if (sec === null || sec === undefined || sec < 0 || !Number.isFinite(sec)) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (lang === "vi") {
    if (d > 0) return `${d} ngày ${h}g ${m}p`;
    if (h > 0) return `${h}g ${m}p`;
    return `${m} phút`;
  }
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1) return "< 1 ms";
  return `${Math.round(ms)} ms`;
}

export function bytesPerSecToMbps(bps: number): number {
  return (bps * 8) / 1_000_000;
}

export function parseBandList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[:,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .sort((a, b) => Number(a) - Number(b));
}

export function maskSecret(value: string | null | undefined, visible = false): string {
  if (!value) return "—";
  if (visible) return value;
  if (value.length <= 6) return "••••••";
  return `${value.slice(0, 3)}••••••${value.slice(-3)}`;
}

export function formatRelativeTime(tsSec: number, lang: "vi" | "en"): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSec);
  if (diff < 60) return lang === "vi" ? `${diff}g trước` : `${diff}s ago`;
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    return lang === "vi" ? `${m} phút trước` : `${m}m ago`;
  }
  if (diff < 86400) {
    const h = Math.floor(diff / 3600);
    return lang === "vi" ? `${h} giờ trước` : `${h}h ago`;
  }
  const d = new Date(tsSec * 1000);
  return d.toLocaleDateString(lang === "vi" ? "vi-VN" : "en-US", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
