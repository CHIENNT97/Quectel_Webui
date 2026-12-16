import React, { useMemo, useState } from "react";
import type { SignalHistoryEntry } from "../types/api";
import { bestAntenna } from "../lib/rf";

interface Point {
  time: string;
  v4g: number | null;
  v5g: number | null;
}

export function SignalHistoryChart({
  entries,
  metric,
  emptyText,
}: {
  entries: SignalHistoryEntry[];
  metric: "rsrp" | "sinr";
  emptyText: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo<Point[]>(() => {
    return entries.slice(-24).map((e) => {
      const d = new Date(e.ts * 1000);
      const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      return {
        time,
        v4g: bestAntenna(metric === "rsrp" ? e.lte_rsrp : e.lte_sinr, metric),
        v5g: bestAntenna(metric === "rsrp" ? e.nr_rsrp : e.nr_sinr, metric),
      };
    });
  }, [entries, metric]);

  const hasAny = points.some((p) => p.v4g !== null || p.v5g !== null);

  if (!hasAny) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-[var(--text-muted)]">
        {emptyText}
      </div>
    );
  }

  const W = 560;
  const H = 176;
  const padL = 38;
  const padR = 12;
  const padT = 14;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMin = metric === "rsrp" ? -130 : -10;
  const yMax = metric === "rsrp" ? -60 : 35;
  const ticks = metric === "rsrp" ? [-120, -100, -80, -60] : [-5, 5, 15, 25, 35];

  const xOf = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yOf = (v: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, v));
    return padT + ((yMax - clamped) / (yMax - yMin)) * plotH;
  };

  const buildPath = (key: "v4g" | "v5g") => {
    let line = "";
    let area = "";
    let segStart: number | null = null;
    let lastX = 0;

    for (let i = 0; i < points.length; i++) {
      const val = points[i][key];
      if (val === null) {
        if (segStart !== null) {
          area += ` L ${lastX.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${segStart.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
          segStart = null;
        }
        continue;
      }
      const x = xOf(i);
      const y = yOf(val);
      if (segStart === null) {
        line += ` M ${x.toFixed(1)} ${y.toFixed(1)}`;
        area += ` M ${x.toFixed(1)} ${y.toFixed(1)}`;
        segStart = x;
      } else {
        line += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
        area += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      lastX = x;
    }

    if (segStart !== null) {
      area += ` L ${lastX.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${segStart.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    }
    return { line, area };
  };

  const p4 = buildPath("v4g");
  const p5 = buildPath("v5g");
  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];
  const unit = metric === "rsrp" ? "dBm" : "dB";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
            5G NR:{" "}
            <strong className="font-mono-num text-[var(--text-primary)]">
              {activePoint?.v5g !== null && activePoint?.v5g !== undefined
                ? `${activePoint.v5g} ${unit}`
                : "—"}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
            4G LTE:{" "}
            <strong className="font-mono-num text-[var(--text-primary)]">
              {activePoint?.v4g !== null && activePoint?.v4g !== undefined
                ? `${activePoint.v4g} ${unit}`
                : "—"}
            </strong>
          </span>
        </div>
        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
          {activePoint?.time ?? ""}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-44 select-none overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="qm-grad-5g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="qm-grad-4g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#818cf8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {ticks.map((tk) => {
          const y = yOf(tk);
          return (
            <g key={tk}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.09"
                strokeDasharray="3 4"
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
                className="font-mono-num"
              >
                {tk}
              </text>
            </g>
          );
        })}

        {/* Areas */}
        {p4.area && <path d={p4.area} fill="url(#qm-grad-4g)" />}
        {p5.area && <path d={p5.area} fill="url(#qm-grad-5g)" />}

        {/* Lines */}
        {p4.line && (
          <path
            d={p4.line}
            fill="none"
            stroke="#818cf8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {p5.line && (
          <path
            d={p5.line}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* X labels (first, middle, last) */}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1]
          .filter((v, i, arr) => arr.indexOf(v) === i && points[v])
          .map((idx) => (
            <text
              key={idx}
              x={xOf(idx)}
              y={H - 4}
              textAnchor={idx === 0 ? "start" : idx === points.length - 1 ? "end" : "middle"}
              fontSize="10"
              fill="var(--text-muted)"
              className="font-mono-num"
            >
              {points[idx].time}
            </text>
          ))}

        {/* Hover cursor & hit columns */}
        {hoverIdx !== null && points[hoverIdx] && (
          <g>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={padT}
              y2={padT + plotH}
              stroke="var(--accent-bright)"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            {points[hoverIdx].v4g !== null && (
              <circle
                cx={xOf(hoverIdx)}
                cy={yOf(points[hoverIdx].v4g!)}
                r="4"
                fill="#818cf8"
                stroke="var(--bg-canvas)"
                strokeWidth="2"
              />
            )}
            {points[hoverIdx].v5g !== null && (
              <circle
                cx={xOf(hoverIdx)}
                cy={yOf(points[hoverIdx].v5g!)}
                r="4.5"
                fill="#22d3ee"
                stroke="var(--bg-canvas)"
                strokeWidth="2"
              />
            )}
          </g>
        )}

        {points.map((_, i) => {
          const colW = plotW / Math.max(1, points.length);
          return (
            <rect
              key={i}
              x={xOf(i) - colW / 2}
              y={padT}
              width={colW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function LatencySparkline({ samples }: { samples: (number | null)[] }) {
  const recent = samples.slice(-36);
  if (recent.length === 0) {
    return <div className="h-12 flex items-center text-xs text-[var(--text-muted)]">—</div>;
  }

  const valid = recent.filter((v): v is number => v !== null && Number.isFinite(v));
  const maxVal = Math.max(80, ...valid);

  return (
    <div className="flex items-end gap-[2px] h-12 w-full pt-1" aria-label="Latency sparkline">
      {recent.map((v, i) => {
        if (v === null) {
          return (
            <div
              key={i}
              title="Timeout"
              className="flex-1 h-full flex items-end"
            >
              <div className="w-full h-1.5 rounded-t bg-rose-500/75" />
            </div>
          );
        }
        const hPct = Math.max(12, Math.min(100, Math.round((v / maxVal) * 100)));
        const tone =
          v <= 35
            ? "bg-emerald-400/85"
            : v <= 70
              ? "bg-cyan-400/85"
              : v <= 120
                ? "bg-amber-400/85"
                : "bg-rose-400/85";
        return (
          <div
            key={i}
            title={`${Math.round(v)} ms`}
            className="flex-1 h-full flex items-end"
          >
            <div
              className={`w-full rounded-t transition-all duration-200 ${tone}`}
              style={{ height: `${hPct}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}
