import React from "react";

/**
 * Vivid, Ultra-Lightweight 5G Telecom / RF Tech Background.
 * Pure SVG + CSS keyframes (zero JS animation loops, zero heavy blur filters).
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
      <div className="qm-bg-5g-glow-3" />

      {/* 2. Cyber Grid + Dot Matrix */}
      <div className="qm-bg-5g-grid" />
      <div className="qm-bg-5g-dots" />

      {/* 3. SVG Vector Layer: Hex Cellular Mesh, 5G RF Signal Waves, Radar & Circuit Traces */}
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
            width="60"
            height="104"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M30 0 L60 17.32 L60 51.96 L30 69.28 L0 51.96 L0 17.32 Z M30 69.28 L30 104 M0 86.6 L30 104 L60 86.6"
              stroke="var(--accent-bright)"
              strokeWidth="1"
              strokeOpacity="var(--bg-hex-opacity)"
            />
          </pattern>

          {/* Soft vignette mask so hex grid spans generously without harsh edges */}
          <radialGradient id="qm-hex-mask-grad" cx="72%" cy="24%" r="78%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="65%" stopColor="white" stopOpacity="0.55" />
            <stop offset="100%" stopColor="white" stopOpacity="0.1" />
          </radialGradient>
          <mask id="qm-hex-mask">
            <rect width="1440" height="900" fill="url(#qm-hex-mask-grad)" />
          </mask>

          {/* Radar sweep wedge gradient */}
          <linearGradient id="qm-radar-wedge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-bright)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>

          {/* Trace line gradients */}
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

        {/* Cellular Hexagonal Mesh */}
        <rect
          width="1440"
          height="900"
          fill="url(#qm-hex-5g)"
          mask="url(#qm-hex-mask)"
        />

        {/* 5G RF Concentric Radar / Signal Waves (Top-Right) */}
        <g transform="translate(1220, 160)" opacity="var(--bg-wave-opacity)">
          {/* Subtle rotating radar sweep sector */}
          <g className="qm-5g-spin-slow">
            <path d="M0 0 L0 -280 A 280 280 0 0 1 198 -198 Z" fill="url(#qm-radar-wedge)" />
          </g>
          <circle
            r="85"
            stroke="var(--accent-bright)"
            strokeWidth="1.5"
            strokeDasharray="8 8"
            className="qm-5g-spin-slow"
          />
          <circle
            r="165"
            stroke="var(--accent-bright)"
            strokeWidth="1.2"
            strokeOpacity="0.75"
            className="qm-5g-pulse"
          />
          <circle
            r="260"
            stroke="var(--accent)"
            strokeWidth="1.1"
            strokeDasharray="14 10"
            strokeOpacity="0.6"
            className="qm-5g-spin-rev"
          />
          <circle
            r="370"
            stroke="var(--accent)"
            strokeWidth="1"
            strokeOpacity="0.4"
          />
          <circle
            r="490"
            stroke="var(--accent)"
            strokeWidth="0.9"
            strokeDasharray="5 14"
            strokeOpacity="0.28"
          />
          {/* Crosshair ticks */}
          <line x1="-110" y1="0" x2="-92" y2="0" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="92" y1="0" x2="110" y2="0" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="0" y1="-110" x2="0" y2="-92" stroke="var(--accent-bright)" strokeWidth="1.4" />
          <line x1="0" y1="92" x2="0" y2="110" stroke="var(--accent-bright)" strokeWidth="1.4" />
          {/* Core 5G Transmitter Node */}
          <circle r="6" fill="var(--accent-bright)" />
          <circle r="18" stroke="var(--accent-bright)" strokeWidth="1.5" strokeOpacity="0.8" />
        </g>

        {/* Secondary RF Wave Arcs (Bottom-Left) */}
        <g transform="translate(130, 810)" opacity="var(--bg-wave-opacity)">
          <circle r="120" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.6" />
          <circle
            r="220"
            stroke="var(--accent)"
            strokeWidth="1.1"
            strokeDasharray="10 12"
            strokeOpacity="0.48"
            className="qm-5g-spin-rev"
          />
          <circle r="330" stroke="var(--accent)" strokeWidth="0.9" strokeOpacity="0.3" />
          <circle r="5" fill="var(--accent-bright)" />
          <circle r="14" stroke="var(--accent-bright)" strokeWidth="1.2" strokeOpacity="0.65" />
        </g>

        {/* High-Speed Telecom / PCB Circuit Traces & Animated Data Packets */}
        <g opacity="var(--bg-trace-opacity)">
          {/* Upper left to center-top */}
          <path
            d="M-20 140 L170 140 L225 85 L490 85 L540 135 L780 135"
            stroke="url(#qm-trace-grad-1)"
            strokeWidth="1.4"
          />
          <path
            d="M-20 140 L170 140 L225 85 L490 85 L540 135 L780 135"
            stroke="var(--accent-bright)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="42 320"
            className="qm-5g-flow"
          />
          <circle cx="170" cy="140" r="3.5" fill="var(--accent-bright)" />
          <circle cx="490" cy="85" r="3" fill="var(--accent-bright)" />
          <circle cx="780" cy="135" r="3.8" fill="var(--accent-bright)" />

          {/* Left side vertical fiber bus */}
          <path
            d="M65 0 L65 260 L125 320 L125 560 L70 615 L70 900"
            stroke="url(#qm-trace-grad-2)"
            strokeWidth="1.3"
          />
          <path
            d="M65 0 L65 260 L125 320 L125 560 L70 615 L70 900"
            stroke="var(--accent-bright)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="36 360"
            className="qm-5g-flow-slow"
          />
          <circle cx="65" cy="260" r="3" fill="var(--accent-bright)" />
          <circle cx="125" cy="560" r="3.2" fill="var(--accent-bright)" />

          {/* Right side vertical data bus */}
          <path
            d="M1220 160 L1130 250 L1130 470 L1200 540 L1200 770 L1310 880"
            stroke="url(#qm-trace-grad-2)"
            strokeWidth="1.4"
          />
          <path
            d="M1220 160 L1130 250 L1130 470 L1200 540 L1200 770 L1310 880"
            stroke="var(--accent-bright)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="44 360"
            className="qm-5g-flow-slow"
          />
          <circle cx="1130" cy="250" r="3.5" fill="var(--accent-bright)" />
          <circle cx="1130" cy="470" r="3" fill="var(--accent-bright)" />
          <circle cx="1200" cy="540" r="3.8" fill="var(--accent-bright)" />

          {/* Bottom-left diagonal uplink trace */}
          <path
            d="M130 810 L275 665 L480 665 L545 730 L900 730"
            stroke="url(#qm-trace-grad-1)"
            strokeWidth="1.3"
          />
          <path
            d="M130 810 L275 665 L480 665 L545 730 L900 730"
            stroke="var(--accent-bright)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="38 340"
            className="qm-5g-flow"
          />
          <circle cx="275" cy="665" r="3.2" fill="var(--accent-bright)" />
          <circle cx="545" cy="730" r="3" fill="var(--accent-bright)" />
          <circle cx="900" cy="730" r="3.5" fill="var(--accent-bright)" />
        </g>

        {/* Geometric "5G" Watermark Emblem (Bottom-Right) */}
        <g
          transform="translate(1135, 715)"
          opacity="var(--bg-watermark-opacity)"
          fill="none"
          stroke="var(--accent-bright)"
        >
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
          {/* Signal arcs above 5G */}
          <path d="M178 24 A 24 24 0 0 1 202 48" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M178 9 A 39 39 0 0 1 217 48" strokeWidth="2.1" strokeLinecap="round" opacity="0.78" />
          <path d="M178 -6 A 54 54 0 0 1 232 48" strokeWidth="1.6" strokeLinecap="round" opacity="0.52" />
          <circle cx="178" cy="48" r="4.2" fill="var(--accent-bright)" stroke="none" />
        </g>
      </svg>

      {/* 4. Top-Edge Neon 5G Scanning Beam */}
      <div className="qm-bg-5g-beam" />
    </div>
  );
});
