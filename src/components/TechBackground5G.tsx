import React from "react";

/**
 * Ultra-lightweight 5G Telecom / RF Tech Background.
 * Pure SVG + CSS keyframes (zero JS animation loops, zero heavy filters).
 * Automatically adapts to Dark/Light mode and all 5 accent color presets.
 */
export const TechBackground5G = React.memo(function TechBackground5G() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none qm-bg-5g"
    >
      {/* 1. Ambient Dual-Tone 5G Aurora Glows */}
      <div className="qm-bg-5g-glow-1" />
      <div className="qm-bg-5g-glow-2" />

      {/* 2. Perspective Cyber Grid with Radial Fade */}
      <div className="qm-bg-5g-grid" />

      {/* 3. SVG Vector Layer: Hex Cellular Mesh, 5G RF Signal Waves & Circuit Traces */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Hexagonal 5G Cell Tower Grid Pattern */}
          <pattern
            id="qm-hex-5g"
            width="56"
            height="97"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.95)"
          >
            <path
              d="M28 0 L56 16.17 L56 48.5 L28 64.67 L0 48.5 L0 16.17 Z M28 64.67 L28 97 M0 80.83 L28 97 L56 80.83"
              stroke="var(--accent)"
              strokeWidth="0.7"
              strokeOpacity="var(--bg-hex-opacity)"
            />
          </pattern>

          {/* Radial fade mask for hexagonal mesh */}
          <radialGradient id="qm-hex-mask-grad" cx="78%" cy="18%" r="62%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="55%" stopColor="white" stopOpacity="0.45" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="qm-hex-mask">
            <rect width="1440" height="900" fill="url(#qm-hex-mask-grad)" />
          </mask>

          {/* Trace line gradient */}
          <linearGradient id="qm-trace-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--accent-bright)" stopOpacity="0.85" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="qm-trace-grad-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-bright)" stopOpacity="0.6" />
            <stop offset="60%" stopColor="var(--accent)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Cellular Hexagonal Mesh (Top-Right focal area) */}
        <rect
          width="1440"
          height="900"
          fill="url(#qm-hex-5g)"
          mask="url(#qm-hex-mask)"
        />

        {/* 5G RF Concentric Radar / Signal Waves (Top-Right) */}
        <g transform="translate(1240, 140)" opacity="var(--bg-wave-opacity)">
          <circle
            r="90"
            stroke="var(--accent-bright)"
            strokeWidth="1.2"
            strokeDasharray="6 8"
            className="qm-5g-spin-slow"
          />
          <circle
            r="175"
            stroke="var(--accent)"
            strokeWidth="1"
            strokeOpacity="0.65"
            className="qm-5g-pulse"
          />
          <circle
            r="270"
            stroke="var(--accent)"
            strokeWidth="0.9"
            strokeDasharray="12 10"
            strokeOpacity="0.45"
            className="qm-5g-spin-rev"
          />
          <circle
            r="380"
            stroke="var(--accent)"
            strokeWidth="0.8"
            strokeOpacity="0.3"
          />
          <circle
            r="500"
            stroke="var(--accent)"
            strokeWidth="0.7"
            strokeDasharray="4 14"
            strokeOpacity="0.22"
          />
          {/* Core 5G Transmitter Node */}
          <circle r="5" fill="var(--accent-bright)" />
          <circle r="16" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.7" />
        </g>

        {/* Secondary RF Wave Arcs (Bottom-Left) */}
        <g transform="translate(110, 820)" opacity="var(--bg-wave-opacity)">
          <circle r="130" stroke="var(--accent)" strokeWidth="0.9" strokeOpacity="0.5" />
          <circle
            r="230"
            stroke="var(--accent)"
            strokeWidth="0.8"
            strokeDasharray="8 12"
            strokeOpacity="0.35"
          />
          <circle r="340" stroke="var(--accent)" strokeWidth="0.7" strokeOpacity="0.2" />
          <circle r="4" fill="var(--accent-bright)" opacity="0.8" />
        </g>

        {/* High-Speed Telecom / PCB Circuit Traces */}
        <g opacity="var(--bg-trace-opacity)">
          {/* Upper left to center-top */}
          <path
            d="M-20 150 L180 150 L230 100 L480 100 L520 140 L740 140"
            stroke="url(#qm-trace-grad-1)"
            strokeWidth="1.2"
          />
          <path
            d="M-20 150 L180 150 L230 100 L480 100 L520 140 L740 140"
            stroke="var(--accent-bright)"
            strokeWidth="1.6"
            strokeDasharray="28 320"
            className="qm-5g-flow"
          />
          <circle cx="180" cy="150" r="2.8" fill="var(--accent-bright)" />
          <circle cx="480" cy="100" r="2.5" fill="var(--accent)" />
          <circle cx="740" cy="140" r="3" fill="var(--accent-bright)" />

          {/* Right side vertical data bus */}
          <path
            d="M1240 140 L1140 240 L1140 460 L1210 530 L1210 780 L1320 890"
            stroke="url(#qm-trace-grad-2)"
            strokeWidth="1.2"
          />
          <path
            d="M1240 140 L1140 240 L1140 460 L1210 530 L1210 780 L1320 890"
            stroke="var(--accent-bright)"
            strokeWidth="1.8"
            strokeDasharray="36 360"
            className="qm-5g-flow-slow"
          />
          <circle cx="1140" cy="240" r="2.8" fill="var(--accent-bright)" />
          <circle cx="1140" cy="460" r="2.5" fill="var(--accent)" />
          <circle cx="1210" cy="530" r="3" fill="var(--accent-bright)" />

          {/* Bottom-left diagonal uplink trace */}
          <path
            d="M110 820 L260 670 L460 670 L530 740 L860 740"
            stroke="url(#qm-trace-grad-1)"
            strokeWidth="1.1"
          />
          <circle cx="260" cy="670" r="2.5" fill="var(--accent-bright)" />
          <circle cx="530" cy="740" r="2.5" fill="var(--accent)" />
          <circle cx="860" cy="740" r="2.8" fill="var(--accent-bright)" />
        </g>

        {/* Subtle Geometric "5G" Watermark Emblem (Bottom-Right) */}
        <g
          transform="translate(1155, 725)"
          opacity="var(--bg-watermark-opacity)"
          fill="none"
          stroke="var(--accent-bright)"
        >
          <text
            x="0"
            y="105"
            fontFamily="JetBrains Mono, Consolas, ui-monospace, monospace"
            fontSize="128"
            fontWeight="800"
            letterSpacing="-4"
            strokeWidth="1.4"
            fill="var(--accent)"
            fillOpacity="0.06"
          >
            5G
          </text>
          {/* Signal arcs above 5G */}
          <path d="M168 24 A 24 24 0 0 1 192 48" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M168 10 A 38 38 0 0 1 206 48" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
          <path d="M168 -4 A 52 52 0 0 1 220 48" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
          <circle cx="168" cy="48" r="3.5" fill="var(--accent-bright)" stroke="none" />
        </g>
      </svg>

      {/* 4. Subtle Top-Edge Scanning Beam */}
      <div className="qm-bg-5g-beam" />
    </div>
  );
});
