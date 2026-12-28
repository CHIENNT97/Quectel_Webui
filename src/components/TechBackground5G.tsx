import React from "react";
import { useTheme } from "../lib/theme";

const SNOWFLAKES = [
  { left: "6%", size: 18, dur: "13s", delay: "-2s", op: 0.72 },
  { left: "15%", size: 12, dur: "17s", delay: "-9s", op: 0.55 },
  { left: "24%", size: 22, dur: "15s", delay: "-5s", op: 0.65 },
  { left: "34%", size: 14, dur: "19s", delay: "-12s", op: 0.5 },
  { left: "45%", size: 16, dur: "14s", delay: "-4s", op: 0.6 },
  { left: "56%", size: 20, dur: "16s", delay: "-11s", op: 0.68 },
  { left: "67%", size: 13, dur: "18s", delay: "-7s", op: 0.52 },
  { left: "77%", size: 24, dur: "14s", delay: "-1s", op: 0.75 },
  { left: "86%", size: 15, dur: "16s", delay: "-8s", op: 0.6 },
  { left: "94%", size: 19, dur: "13s", delay: "-6s", op: 0.7 },
];

const TET_BLOSSOMS = [
  { left: "8%", size: 18, dur: "14s", delay: "-2s", color: "#fbbf24" },
  { left: "18%", size: 15, dur: "17s", delay: "-8s", color: "#fb7185" },
  { left: "29%", size: 20, dur: "15s", delay: "-4s", color: "#f59e0b" },
  { left: "42%", size: 14, dur: "19s", delay: "-11s", color: "#fda4af" },
  { left: "55%", size: 19, dur: "16s", delay: "-6s", color: "#fbbf24" },
  { left: "68%", size: 16, dur: "15s", delay: "-13s", color: "#fb7185" },
  { left: "80%", size: 22, dur: "13s", delay: "-3s", color: "#f59e0b" },
  { left: "91%", size: 17, dur: "18s", delay: "-9s", color: "#fda4af" },
];

const VALENTINE_HEARTS = [
  { left: "7%", size: 24, dur: "14s", delay: "-1s", color: "#f43f5e", op: 0.55 },
  { left: "17%", size: 16, dur: "18s", delay: "-9s", color: "#ec4899", op: 0.45 },
  { left: "28%", size: 30, dur: "16s", delay: "-5s", color: "#fb7185", op: 0.48 },
  { left: "41%", size: 18, dur: "19s", delay: "-13s", color: "#f43f5e", op: 0.42 },
  { left: "54%", size: 22, dur: "15s", delay: "-7s", color: "#ec4899", op: 0.5 },
  { left: "67%", size: 28, dur: "17s", delay: "-3s", color: "#fb7185", op: 0.52 },
  { left: "79%", size: 20, dur: "14s", delay: "-11s", color: "#f43f5e", op: 0.55 },
  { left: "90%", size: 26, dur: "16s", delay: "-6s", color: "#ec4899", op: 0.48 },
];

function Background5G() {
  return (
    <>
      <div className="qm-bg-5g-glow-1" />
      <div className="qm-bg-5g-glow-2" />
      <div className="qm-bg-5g-glow-3" />
      <div className="qm-bg-5g-grid" />
      <div className="qm-bg-5g-dots" />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="qm-hex-5g" width="60" height="104" patternUnits="userSpaceOnUse">
            <path
              d="M30 0 L60 17.32 L60 51.96 L30 69.28 L0 51.96 L0 17.32 Z M30 69.28 L30 104 M0 86.6 L30 104 L60 86.6"
              stroke="var(--accent-bright)"
              strokeWidth="1"
              strokeOpacity="var(--bg-hex-opacity)"
            />
          </pattern>
          <radialGradient id="qm-hex-mask-grad" cx="72%" cy="24%" r="78%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="65%" stopColor="white" stopOpacity="0.55" />
            <stop offset="100%" stopColor="white" stopOpacity="0.1" />
          </radialGradient>
          <mask id="qm-hex-mask">
            <rect width="1440" height="900" fill="url(#qm-hex-mask-grad)" />
          </mask>
          <linearGradient id="qm-radar-wedge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-bright)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="qm-trace-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.1" />
            <stop offset="50%" stopColor="var(--accent-bright)" stopOpacity="0.9" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="qm-trace-grad-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-bright)" stopOpacity="0.8" />
            <stop offset="60%" stopColor="var(--accent)" stopOpacity="0.4" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#qm-hex-5g)" mask="url(#qm-hex-mask)" />

        <g transform="translate(1220, 160)" opacity="var(--bg-wave-opacity)">
          <g className="qm-5g-spin-slow">
            <path d="M0 0 L0 -280 A 280 280 0 0 1 198 -198 Z" fill="url(#qm-radar-wedge)" />
          </g>
          <circle r="85" stroke="var(--accent-bright)" strokeWidth="1.5" strokeDasharray="8 8" className="qm-5g-spin-slow" />
          <circle r="165" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.75" className="qm-5g-pulse" />
          <circle r="260" stroke="var(--accent)" strokeWidth="1.1" strokeDasharray="14 10" strokeOpacity="0.6" className="qm-5g-spin-rev" />
          <circle r="370" stroke="var(--accent)" strokeWidth="1" strokeOpacity="0.4" />
          <circle r="490" stroke="var(--accent)" strokeWidth="0.9" strokeDasharray="5 14" strokeOpacity="0.28" />
          <line x1="-110" y1="0" x2="-92" y2="0" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="92" y1="0" x2="110" y2="0" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="0" y1="-110" x2="0" y2="-92" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="0" y1="92" x2="0" y2="110" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <circle r="6" fill="var(--accent-bright)" />
          <circle r="18" stroke="var(--accent-bright)" strokeWidth="1.5" strokeOpacity="0.8" />
        </g>

        <g transform="translate(130, 810)" opacity="var(--bg-wave-opacity)">
          <circle r="120" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.6" />
          <circle r="220" stroke="var(--accent)" strokeWidth="1.1" strokeDasharray="10 12" strokeOpacity="0.48" className="qm-5g-spin-rev" />
          <circle r="330" stroke="var(--accent)" strokeWidth="0.9" strokeOpacity="0.3" />
          <circle r="5" fill="var(--accent-bright)" />
          <circle r="14" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.65" />
        </g>

        <g opacity="var(--bg-trace-opacity)">
          <path d="M-20 140 L170 140 L225 85 L490 85 L540 135 L780 135" stroke="url(#qm-trace-grad-1)" strokeWidth="1.4" />
          <path d="M-20 140 L170 140 L225 85 L490 85 L540 135 L780 135" stroke="var(--accent-bright)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="42 320" className="qm-5g-flow" />
          <circle cx="170" cy="140" r="3.5" fill="var(--accent-bright)" />
          <circle cx="490" cy="85" r="3" fill="var(--accent-bright)" />
          <circle cx="780" cy="135" r="3.8" fill="var(--accent-bright)" />

          <path d="M65 0 L65 260 L125 320 L125 560 L70 615 L70 900" stroke="url(#qm-trace-grad-2)" strokeWidth="1.3" />
          <path d="M65 0 L65 260 L125 320 L125 560 L70 615 L70 900" stroke="var(--accent-bright)" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="36 360" className="qm-5g-flow-slow" />
          <circle cx="65" cy="260" r="3" fill="var(--accent-bright)" />
          <circle cx="125" cy="560" r="3.2" fill="var(--accent-bright)" />

          <path d="M1220 160 L1130 250 L1130 470 L1200 540 L1200 770 L1310 880" stroke="url(#qm-trace-grad-2)" strokeWidth="1.4" />
          <path d="M1220 160 L1130 250 L1130 470 L1200 540 L1200 770 L1310 880" stroke="var(--accent-bright)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="44 360" className="qm-5g-flow-slow" />
          <circle cx="1130" cy="250" r="3.5" fill="var(--accent-bright)" />
          <circle cx="1130" cy="470" r="3" fill="var(--accent-bright)" />
          <circle cx="1200" cy="540" r="3.8" fill="var(--accent-bright)" />

          <path d="M130 810 L275 665 L480 665 L545 730 L900 730" stroke="url(#qm-trace-grad-1)" strokeWidth="1.3" />
          <path d="M130 810 L275 665 L480 665 L545 730 L900 730" stroke="var(--accent-bright)" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="38 340" className="qm-5g-flow" />
          <circle cx="275" cy="665" r="3.2" fill="var(--accent-bright)" />
          <circle cx="545" cy="730" r="3" fill="var(--accent-bright)" />
          <circle cx="900" cy="730" r="3.5" fill="var(--accent-bright)" />
        </g>

        <g transform="translate(1135, 715)" opacity="var(--bg-watermark-opacity)" fill="none" stroke="var(--accent-bright)">
          <text
            x="0"
            y="112"
            fontFamily="JetBrains Mono, Consolas, ui-monospace, monospace"
            fontSize="136"
            fontWeight="800"
            letterSpacing="-4"
            strokeWidth="1.8"
            fill="var(--accent)"
            fillOpacity="0.12"
          >
            5G
          </text>
          <path d="M178 24 A 24 24 0 0 1 202 48" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M178 9 A 39 39 0 0 1 217 48" strokeWidth="2.1" strokeLinecap="round" opacity="0.78" />
          <path d="M178 -6 A 54 54 0 0 1 232 48" strokeWidth="1.6" strokeLinecap="round" opacity="0.52" />
          <circle cx="178" cy="48" r="4.2" fill="var(--accent-bright)" stroke="none" />
        </g>
      </svg>

      <div className="qm-bg-5g-beam" />
    </>
  );
}

function BackgroundTet() {
  return (
    <>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(680px 440px at 14% 8%, rgba(220, 38, 38, 0.30), transparent 72%), radial-gradient(640px 460px at 88% 12%, rgba(245, 158, 11, 0.24), transparent 72%), radial-gradient(560px 380px at 50% 95%, rgba(220, 38, 38, 0.20), transparent 72%)",
        }}
      />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="qm-tet-lattice" width="56" height="56" patternUnits="userSpaceOnUse">
            <path
              d="M28 0 L56 28 L28 56 L0 28 Z"
              stroke="#fbbf24"
              strokeWidth="0.75"
              strokeOpacity="0.14"
            />
            <circle cx="28" cy="28" r="3" stroke="#f59e0b" strokeWidth="0.7" strokeOpacity="0.16" />
          </pattern>
          <radialGradient id="qm-lantern-grad" cx="45%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#ff6b6b" />
            <stop offset="55%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#991b1b" />
          </radialGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#qm-tet-lattice)" />

        {/* Golden Firework Starbursts */}
        <g transform="translate(260, 180)" className="qm-5g-pulse" opacity="0.58">
          {Array.from({ length: 12 }).map((_, i) => (
            <line
              key={i}
              x1="0"
              y1="-18"
              x2="0"
              y2="-72"
              stroke="#fbbf24"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="16 8 6 10"
              transform={`rotate(${i * 30})`}
            />
          ))}
          <circle r="5" fill="#fde68a" />
        </g>

        <g transform="translate(1150, 230)" className="qm-5g-pulse" style={{ animationDelay: "-2s" }} opacity="0.52">
          {Array.from({ length: 12 }).map((_, i) => (
            <line
              key={i}
              x1="0"
              y1="-14"
              x2="0"
              y2="-58"
              stroke="#f59e0b"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="12 7 5 9"
              transform={`rotate(${i * 30})`}
            />
          ))}
          <circle r="4" fill="#fef08a" />
        </g>

        {/* Left Hanging Red Lantern */}
        <g transform="translate(96, 0)" className="qm-bg-sway" opacity="0.82">
          <line x1="0" y1="0" x2="0" y2="74" stroke="#fbbf24" strokeWidth="2.5" />
          <rect x="-18" y="72" width="36" height="9" rx="3" fill="#f59e0b" />
          <ellipse cx="0" cy="126" rx="44" ry="48" fill="url(#qm-lantern-grad)" stroke="#fbbf24" strokeWidth="1.6" />
          <ellipse cx="0" cy="126" rx="22" ry="48" stroke="#fbbf24" strokeWidth="1" strokeOpacity="0.6" />
          <rect x="-16" y="172" width="32" height="8" rx="3" fill="#f59e0b" />
          <line x1="0" y1="180" x2="0" y2="232" stroke="#f59e0b" strokeWidth="2.5" />
          <line x1="-6" y1="184" x2="-10" y2="224" stroke="#ef4444" strokeWidth="2" />
          <line x1="6" y1="184" x2="10" y2="224" stroke="#ef4444" strokeWidth="2" />
        </g>

        {/* Right Hanging Red Lantern */}
        <g transform="translate(1335, 0)" className="qm-bg-sway" style={{ animationDelay: "-2.4s" }} opacity="0.82">
          <line x1="0" y1="0" x2="0" y2="96" stroke="#fbbf24" strokeWidth="2.5" />
          <rect x="-16" y="94" width="32" height="8" rx="3" fill="#f59e0b" />
          <ellipse cx="0" cy="142" rx="38" ry="42" fill="url(#qm-lantern-grad)" stroke="#fbbf24" strokeWidth="1.6" />
          <ellipse cx="0" cy="142" rx="19" ry="42" stroke="#fbbf24" strokeWidth="1" strokeOpacity="0.6" />
          <rect x="-14" y="182" width="28" height="8" rx="3" fill="#f59e0b" />
          <line x1="0" y1="190" x2="0" y2="236" stroke="#f59e0b" strokeWidth="2.2" />
          <line x1="-5" y1="194" x2="-8" y2="228" stroke="#ef4444" strokeWidth="1.8" />
          <line x1="5" y1="194" x2="8" y2="228" stroke="#ef4444" strokeWidth="1.8" />
        </g>

        {/* Decorative Apricot Blossom Branch (Bottom-Right) */}
        <g transform="translate(1080, 680)" opacity="0.45">
          <path d="M360 220 Q240 160 170 110 T20 40" stroke="#b45309" strokeWidth="5" strokeLinecap="round" />
          <path d="M220 142 Q190 95 230 50" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
          {[
            [170, 110, 16, "#fbbf24"],
            [230, 50, 14, "#fbbf24"],
            [115, 76, 18, "#f59e0b"],
            [45, 48, 13, "#fbbf24"],
            [270, 165, 15, "#fb7185"],
          ].map(([cx, cy, r, fill], idx) => (
            <g key={idx} transform={`translate(${cx}, ${cy})`}>
              {[0, 72, 144, 216, 288].map((deg) => (
                <ellipse
                  key={deg}
                  cx="0"
                  cy={-Number(r) * 0.55}
                  rx={Number(r) * 0.36}
                  ry={Number(r) * 0.5}
                  fill={String(fill)}
                  transform={`rotate(${deg})`}
                />
              ))}
              <circle r={Number(r) * 0.22} fill="#dc2626" />
            </g>
          ))}
        </g>
      </svg>

      {/* Falling Hoa Mai & Hoa Đào petals */}
      {TET_BLOSSOMS.map((b, i) => (
        <svg
          key={i}
          className="qm-bg-fall"
          style={{
            left: b.left,
            width: b.size,
            height: b.size,
            animationDuration: b.dur,
            animationDelay: b.delay,
          }}
          viewBox="-14 -14 28 28"
        >
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-6"
              rx="3.8"
              ry="5.4"
              fill={b.color}
              fillOpacity="0.82"
              transform={`rotate(${deg})`}
            />
          ))}
          <circle r="2.2" fill="#dc2626" />
        </svg>
      ))}

      <div
        className="absolute top-0 inset-x-0 h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, #ef4444 25%, #fbbf24 50%, #ef4444 75%, transparent)",
        }}
      />
    </>
  );
}

function BackgroundChristmas() {
  const bulbs = [
    { x: 90, y: 28, c: "#ef4444" },
    { x: 240, y: 42, c: "#fbbf24" },
    { x: 400, y: 24, c: "#10b981" },
    { x: 560, y: 44, c: "#38bdf8" },
    { x: 720, y: 26, c: "#ef4444" },
    { x: 880, y: 44, c: "#fbbf24" },
    { x: 1040, y: 24, c: "#10b981" },
    { x: 1200, y: 42, c: "#38bdf8" },
    { x: 1350, y: 26, c: "#ef4444" },
  ];

  return (
    <>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(660px 440px at 16% 6%, rgba(16, 185, 129, 0.24), transparent 72%), radial-gradient(660px 460px at 86% 10%, rgba(56, 189, 248, 0.20), transparent 72%), radial-gradient(560px 380px at 80% 96%, rgba(239, 68, 68, 0.18), transparent 72%)",
        }}
      />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Twinkling Fairy Light Garland at Top */}
        <path
          d="M0 10 Q165 62 320 18 T640 24 T960 18 T1280 24 T1440 12"
          stroke="rgba(148, 163, 184, 0.35)"
          strokeWidth="1.5"
        />
        {bulbs.map((b, i) => (
          <g key={i} className="qm-bg-twinkle" style={{ animationDelay: `${-i * 0.45}s` }}>
            <circle cx={b.x} cy={b.y} r="12" fill={b.c} fillOpacity="0.22" />
            <circle cx={b.x} cy={b.y} r="4.5" fill={b.c} />
          </g>
        ))}

        {/* Stylized Pine / Christmas Tree Silhouette (Bottom-Right) */}
        <g transform="translate(1250, 610)" opacity="0.46">
          <polygon points="0,0 -48,75 48,75" fill="#059669" />
          <polygon points="0,48 -68,140 68,140" fill="#047857" />
          <polygon points="0,104 -90,215 90,215" fill="#065f46" />
          <rect x="-14" y="215" width="28" height="42" rx="4" fill="#92400e" />
          {/* Golden Star Topper */}
          <path
            d="M0 -24 L5.5 -8 L22 -7.5 L9 3 L13.5 19 L0 9.5 L-13.5 19 L-9 3 L-22 -7.5 L-5.5 -8 Z"
            fill="#fbbf24"
            className="qm-bg-twinkle"
          />
          {/* Ornaments */}
          <circle cx="-18" cy="58" r="4.5" fill="#ef4444" />
          <circle cx="22" cy="108" r="5" fill="#fbbf24" />
          <circle cx="-34" cy="132" r="4.5" fill="#38bdf8" />
          <circle cx="40" cy="182" r="5" fill="#ef4444" />
          <circle cx="-26" cy="192" r="5" fill="#fbbf24" />
        </g>

        {/* Secondary Pine Tree (Bottom-Left) */}
        <g transform="translate(120, 680)" opacity="0.34">
          <polygon points="0,0 -38,62 38,62" fill="#059669" />
          <polygon points="0,42 -56,120 56,120" fill="#047857" />
          <polygon points="0,92 -72,185 72,185" fill="#065f46" />
          <circle cx="0" cy="-6" r="5" fill="#fbbf24" className="qm-bg-twinkle" />
        </g>
      </svg>

      {/* Falling Snowflakes */}
      {SNOWFLAKES.map((s, i) => (
        <svg
          key={i}
          className="qm-bg-fall"
          style={{
            left: s.left,
            width: s.size,
            height: s.size,
            opacity: s.op,
            animationDuration: s.dur,
            animationDelay: s.delay,
          }}
          viewBox="-12 -12 24 24"
          stroke="#e0f2fe"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          {[0, 60, 120].map((deg) => (
            <line key={deg} x1="0" y1="-9" x2="0" y2="9" transform={`rotate(${deg})`} />
          ))}
          <circle r="2" fill="#bae6fd" stroke="none" />
        </svg>
      ))}

      <div
        className="absolute top-0 inset-x-0 h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, #10b981 25%, #e0f2fe 50%, #ef4444 75%, transparent)",
        }}
      />
    </>
  );
}

function BackgroundVietnamFlag() {
  return (
    <>
      {/* Rich Crimson Flag Glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(780px 520px at 78% 22%, rgba(218, 37, 29, 0.36), transparent 74%), radial-gradient(640px 440px at 14% 84%, rgba(218, 37, 29, 0.26), transparent 72%), radial-gradient(500px 340px at 78% 22%, rgba(255, 205, 0, 0.16), transparent 65%)",
        }}
      />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="qm-vn-wave" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#da251d" stopOpacity="0.06" />
            <stop offset="35%" stopColor="#ff4d42" stopOpacity="0.18" />
            <stop offset="65%" stopColor="#991b1b" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#da251d" stopOpacity="0.05" />
          </linearGradient>
          <radialGradient id="qm-vn-star-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffcd00" stopOpacity="0.38" />
            <stop offset="55%" stopColor="#ffcd00" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#ffcd00" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Flowing Silk Flag Ripples */}
        <path
          d="M-40 160 C260 60 540 260 880 140 C1120 55 1300 180 1500 110 L1500 320 C1280 390 1080 260 840 340 C520 445 240 260 -40 360 Z"
          fill="url(#qm-vn-wave)"
          className="qm-bg-wave"
        />
        <path
          d="M-40 560 C280 460 600 660 940 540 C1180 455 1320 570 1500 500 L1500 720 C1280 785 1120 670 880 740 C560 840 260 660 -40 760 Z"
          fill="url(#qm-vn-wave)"
          className="qm-bg-wave"
          style={{ animationDelay: "-3.5s" }}
        />

        {/* Hero 5-Pointed Golden Star (Upper-Right) */}
        <g transform="translate(1140, 235)">
          <circle r="220" fill="url(#qm-vn-star-halo)" className="qm-5g-pulse" />
          {/* Subtle radiating sunbeams */}
          <g opacity="0.22" className="qm-5g-spin-slow">
            {Array.from({ length: 16 }).map((_, i) => (
              <line
                key={i}
                x1="0"
                y1="-145"
                x2="0"
                y2="-240"
                stroke="#ffcd00"
                strokeWidth="1.5"
                strokeDasharray="18 10"
                transform={`rotate(${i * 22.5})`}
              />
            ))}
          </g>
          {/* Classic Golden Star */}
          <path
            d="M0 -118 L27.7 -38.2 L112.2 -36.5 L44.9 14.6 L69.4 95.5 L0 47.2 L-69.4 95.5 L-44.9 14.6 L-112.2 -36.5 L-27.7 -38.2 Z"
            fill="#ffcd00"
            fillOpacity="0.42"
            stroke="#fde047"
            strokeWidth="2.2"
          />
        </g>

        {/* Secondary Subtle Star (Bottom-Left) */}
        <g transform="translate(150, 760) scale(0.45)" opacity="0.35">
          <path
            d="M0 -118 L27.7 -38.2 L112.2 -36.5 L44.9 14.6 L69.4 95.5 L0 47.2 L-69.4 95.5 L-44.9 14.6 L-112.2 -36.5 L-27.7 -38.2 Z"
            fill="#ffcd00"
            fillOpacity="0.35"
            stroke="#fde047"
            strokeWidth="2.5"
          />
        </g>

        {/* Golden Sparkles */}
        {[
          [220, 140],
          [480, 90],
          [820, 170],
          [940, 480],
          [340, 620],
          [1280, 680],
        ].map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="3"
            fill="#fde047"
            className="qm-bg-twinkle"
            style={{ animationDelay: `${-i * 0.7}s` }}
          />
        ))}
      </svg>

      <div
        className="absolute top-0 inset-x-0 h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, #da251d 22%, #ffcd00 50%, #da251d 78%, transparent)",
        }}
      />
    </>
  );
}

function BackgroundValentine() {
  return (
    <>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(680px 460px at 18% 12%, rgba(244, 63, 94, 0.28), transparent 72%), radial-gradient(660px 460px at 84% 18%, rgba(236, 72, 153, 0.25), transparent 72%), radial-gradient(600px 420px at 50% 94%, rgba(251, 113, 133, 0.22), transparent 72%)",
        }}
      />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Romantic Bokeh Orbs */}
        {[
          [190, 210, 72, "#f43f5e", 0.12],
          [1210, 190, 96, "#ec4899", 0.14],
          [1040, 670, 80, "#fb7185", 0.11],
          [260, 730, 64, "#ec4899", 0.12],
        ].map(([cx, cy, r, fill, op], i) => (
          <circle
            key={i}
            cx={Number(cx)}
            cy={Number(cy)}
            r={Number(r)}
            fill={String(fill)}
            fillOpacity={Number(op)}
            className="qm-5g-pulse"
            style={{ animationDelay: `${-i * 1.1}s` }}
          />
        ))}

        {/* Soft Ribbon Curves */}
        <path
          d="M-40 240 C300 120 560 360 920 220 C1160 125 1320 220 1480 150"
          stroke="#fb7185"
          strokeWidth="1.5"
          strokeOpacity="0.32"
        />
        <path
          d="M-40 680 C320 580 620 780 980 660 C1200 585 1340 670 1480 610"
          stroke="#f472b6"
          strokeWidth="1.5"
          strokeOpacity="0.28"
        />

        {/* Hero Outlined Heart Accent (Top-Right) */}
        <g transform="translate(1190, 175) scale(3.6)" opacity="0.34">
          <path
            d="M0 16 C-2 -2 -26 -4 -26 14 C-26 28 -8 38 0 46 C8 38 26 28 26 14 C26 -4 2 -2 0 16 Z"
            fill="#f43f5e"
            fillOpacity="0.28"
            stroke="#fb7185"
            strokeWidth="0.9"
          />
        </g>
      </svg>

      {/* Gently Floating Hearts */}
      {VALENTINE_HEARTS.map((h, i) => (
        <svg
          key={i}
          className="qm-bg-float-up"
          style={{
            left: h.left,
            width: h.size,
            height: h.size,
            opacity: h.op,
            animationDuration: h.dur,
            animationDelay: h.delay,
          }}
          viewBox="-28 -6 56 56"
        >
          <path
            d="M0 16 C-2 -2 -26 -4 -26 14 C-26 28 -8 38 0 46 C8 38 26 28 26 14 C26 -4 2 -2 0 16 Z"
            fill={h.color}
          />
        </svg>
      ))}

      <div
        className="absolute top-0 inset-x-0 h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, #f43f5e 25%, #f472b6 50%, #f43f5e 75%, transparent)",
        }}
      />
    </>
  );
}

/**
 * Global selectable background layer.
 * Pure SVG + CSS keyframes (zero JS animation loops, zero heavy blur filters).
 */
export const TechBackground5G = React.memo(function TechBackground5G() {
  const { background } = useTheme();

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none qm-bg-5g"
    >
      {background === "5g" && <Background5G />}
      {background === "tet" && <BackgroundTet />}
      {background === "christmas" && <BackgroundChristmas />}
      {background === "vn" && <BackgroundVietnamFlag />}
      {background === "valentine" && <BackgroundValentine />}
      {background === "none" && (
        <>
          <div className="qm-bg-5g-glow-1" style={{ opacity: 0.5 }} />
          <div className="qm-bg-5g-glow-2" style={{ opacity: 0.45 }} />
        </>
      )}
    </div>
  );
});
