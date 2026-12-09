"use client";

import dynamic from "next/dynamic";
import type { Plot, Reading, WaterDecision } from "@/lib/types";
import { fmtNum } from "@/lib/format";
import { Canvas3DBox } from "./Canvas3DBox";

const SoilColumnScene = dynamic(() => import("./SoilColumnScene"), { ssr: false });

export interface SoilColumn3DProps {
  plot: Plot;
  decision?: WaterDecision;
  reading?: Reading | null;
  valveOpen?: boolean;
  height?: number;
}

function deriveColumnMetrics(plot: Plot, decision?: WaterDecision) {
  const rootZoneMm = Math.max(100, plot.rootZoneMm || 500);
  const tawMm = Math.max(1, decision?.tawMm ?? (plot.tawMm || 90));
  const storedMm = Math.max(0, Math.min(tawMm, decision?.storedMm ?? plot.storedMm));
  const madMm = Math.max(0, Math.min(tawMm, decision?.madMm ?? tawMm * 0.5));
  const storedFrac = storedMm / tawMm;
  const madFrac = madMm / tawMm;
  const shouldIrrigate = decision?.shouldIrrigate ?? storedMm < madMm;
  return { rootZoneMm, tawMm, storedMm, madMm, storedFrac, madFrac, shouldIrrigate };
}

function SoilColumnFallback({
  plot,
  decision,
  reading,
  valveOpen = false,
}: SoilColumn3DProps) {
  const m = deriveColumnMetrics(plot, decision);
  const blockH = m.rootZoneMm >= 550 ? 142 : 122;
  const blockTop = 58;
  const blockBottom = blockTop + blockH;
  const waterH = Math.max(6, Math.round(m.storedFrac * blockH));
  const waterTop = blockBottom - waterH;
  const madY = blockBottom - Math.round(m.madFrac * blockH);

  const y15 = blockTop + Math.min(0.88, 150 / Math.max(250, m.rootZoneMm)) * blockH;
  const y45 = blockTop + Math.min(0.92, 450 / Math.max(250, m.rootZoneMm)) * blockH;
  const waterColor = m.shouldIrrigate ? "#d97706" : "#0284c7";

  return (
    <svg
      viewBox="0 0 360 235"
      className="h-full w-full select-none"
      role="img"
      aria-label={`${plot.name} ${m.rootZoneMm} mm root-zone cutaway`}
    >
      {/* Crop stalks */}
      {[102, 124, 146].map((cx) => (
        <path
          key={cx}
          d={`M${cx},${blockTop - 2} Q${cx + 4},${blockTop - 22} ${cx - 3},${blockTop - 32}`}
          fill="none"
          stroke={plot.crop === "mustard" ? "#ca8a04" : "#15803d"}
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}

      {/* Isometric 3D cutaway box */}
      <polygon
        points={`74,${blockTop} 174,${blockTop} 204,${blockTop - 18} 104,${blockTop - 18}`}
        fill="#7c5d41"
        stroke="#5b432e"
        strokeWidth="1.2"
      />
      <rect x="74" y={blockTop} width="100" height={blockH} fill="#a07b56" fillOpacity="0.45" stroke="#5b432e" strokeWidth="1.2" />
      <polygon
        points={`174,${blockTop} 204,${blockTop - 18} 204,${blockBottom - 18} 174,${blockBottom}`}
        fill="#826142"
        fillOpacity="0.65"
        stroke="#5b432e"
        strokeWidth="1.2"
      />

      {/* Saturation front */}
      <rect x="76" y={waterTop} width="96" height={waterH} fill={waterColor} fillOpacity="0.52" />
      <polygon
        points={`174,${waterTop} 202,${waterTop - 16} 202,${blockBottom - 18} 174,${blockBottom}`}
        fill={waterColor}
        fillOpacity="0.38"
      />

      {/* MAD threshold line */}
      <line
        x1="68"
        y1={madY}
        x2="180"
        y2={madY}
        stroke={m.shouldIrrigate ? "#c83e2b" : "#15803d"}
        strokeWidth="2"
        strokeDasharray="4 3"
      />

      {/* 15 cm and 45 cm probe markers */}
      <line x1="56" y1={y15} x2="96" y2={y15} stroke="#334155" strokeWidth="2.5" />
      <circle cx="96" cy={y15} r="3.5" fill="#0284c7" />
      <line x1="56" y1={y45} x2="96" y2={y45} stroke="#334155" strokeWidth="2.5" />
      <circle cx="96" cy={y45} r="3.5" fill="#0b6e4f" />

      {valveOpen && (
        <g fill="#0284c7">
          <circle cx="108" cy={blockTop + 14} r="3" />
          <circle cx="132" cy={blockTop + 26} r="3" />
          <circle cx="152" cy={blockTop + 18} r="3" />
        </g>
      )}

      {/* Annotations */}
      <g transform="translate(220,42)">
        <text x="0" y="10" fontSize="12.5" fontWeight="700" fill="#0e1f18">
          Root zone · {m.rootZoneMm} mm
        </text>
        <text x="0" y="30" fontSize="11" fill="#0e1f18">
          Stored: {fmtNum(m.storedMm, 1)} / {fmtNum(m.tawMm, 0)} mm
        </text>
        <text x="0" y="48" fontSize="11" fill={m.shouldIrrigate ? "#c83e2b" : "#15803d"}>
          MAD limit: {fmtNum(m.madMm, 1)} mm
        </text>
        <text x="0" y="72" fontSize="10.5" fill="#4e6158">
          15 cm: {reading?.soil15 != null ? `${fmtNum(reading.soil15, 0)}%` : "—"}
        </text>
        <text x="0" y="90" fontSize="10.5" fill="#4e6158">
          45 cm: {reading?.soil45 != null ? `${fmtNum(reading.soil45, 0)}%` : "—"}
        </text>
        <text x="0" y="114" fontSize="10.5" fontWeight="600" fill={valveOpen ? "#0284c7" : "#4e6158"}>
          {valveOpen ? "Valve open · percolating" : decision ? (m.shouldIrrigate ? "Below MAD trigger" : "Moisture above MAD") : "Awaiting FAO-56 decision"}
        </text>
      </g>
    </svg>
  );
}

export function SoilColumn3D({
  plot,
  decision,
  reading = null,
  valveOpen = false,
  height = 260,
}: SoilColumn3DProps) {
  const m = deriveColumnMetrics(plot, decision);

  return (
    <Canvas3DBox
      height={height}
      label={`${plot.name} 3D root-zone soil column`}
      fallback={
        <SoilColumnFallback
          plot={plot}
          decision={decision}
          reading={reading}
          valveOpen={valveOpen}
        />
      }
      renderWebGL={() => (
        <SoilColumnScene
          crop={plot.crop}
          rootZoneMm={m.rootZoneMm}
          storedFrac={m.storedFrac}
          madFrac={m.madFrac}
          shouldIrrigate={m.shouldIrrigate}
          valveOpen={valveOpen}
          soil15Pct={reading?.soil15 ?? null}
          soil45Pct={reading?.soil45 ?? null}
        />
      )}
    />
  );
}
