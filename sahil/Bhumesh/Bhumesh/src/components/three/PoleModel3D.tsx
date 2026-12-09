"use client";

import dynamic from "next/dynamic";
import type { CommandState, Plot, Pole, Reading } from "@/lib/types";
import { fmtNum } from "@/lib/format";
import { Canvas3DBox, type Canvas3DLabels } from "./Canvas3DBox";

const PoleModelScene = dynamic(() => import("./PoleModelScene"), { ssr: false });

export interface PoleModelLabels extends Canvas3DLabels {
  valveOpen?: string;
  valveClosed?: string;
  battery?: string;
  nominal?: string;
  deterrence?: string;
}

export interface PoleModel3DProps {
  pole: Pole;
  plot?: Plot | null;
  reading?: Reading | null;
  command?: CommandState | null;
  guardActive?: boolean;
  sirenOn?: boolean;
  strobeOn?: boolean;
  fault?: string | null;
  compact?: boolean;
  height?: number;
  labels?: PoleModelLabels;
}

function PoleModelFallback({
  pole,
  plot,
  reading,
  command,
  guardActive,
  sirenOn,
  strobeOn,
  fault,
  labels,
}: PoleModel3DProps) {
  const valveOpen = command?.valve === "open" || pole.valve === "open";
  const beaconActive = Boolean(guardActive || sirenOn || strobeOn || (fault && fault !== "none"));
  const beaconColor = fault && fault !== "none" ? "#c83e2b" : beaconActive ? "#d97706" : "#25b487";

  return (
    <svg
      viewBox="0 0 360 230"
      className="h-full w-full select-none"
      role="img"
      aria-label={`${pole.name} hardware isometric twin`}
    >
      <defs>
        <linearGradient id="pole-solar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      {/* Soil disc base */}
      <ellipse cx="145" cy="186" rx="76" ry="22" fill="#cad8d0" stroke="#9eb5a8" strokeWidth="1.2" />

      {/* 15 cm & 45 cm subsurface probes */}
      <line x1="126" y1="184" x2="126" y2="206" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="126" cy="206" r="3" fill="#0284c7" />
      <line x1="164" y1="184" x2="164" y2="218" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="164" cy="218" r="3" fill="#0b6e4f" />

      {/* Brass solenoid valve */}
      <rect x="132" y="160" width="26" height="14" rx="3" fill={valveOpen ? "#0284c7" : "#b83a24"} />
      <text x="166" y="170" fontSize="10" fontWeight="600" fill="#4e6158">
        {valveOpen ? (labels?.valveOpen ?? "Valve: OPEN") : (labels?.valveClosed ?? "Valve: CLOSED")}
      </text>

      {/* Galvanised mast */}
      <rect x="141" y="42" width="8" height="122" rx="2" fill="#64748b" />

      {/* Enclosure box */}
      <polygon points="122,82 162,74 162,130 122,138" fill="#e2dfd5" stroke="#475569" strokeWidth="1.4" />
      <circle cx="151" cy="103" r="3" fill={pole.status === "online" ? "#25b487" : "#d97706"} />

      {/* Tilted Solar panel */}
      <polygon points="104,50 184,34 198,54 118,70" fill="url(#pole-solar)" stroke="#94a3b8" strokeWidth="1.3" />

      {/* Beacon & Antenna */}
      <line x1="172" y1="36" x2="172" y2="12" stroke="#1e293b" strokeWidth="2.2" />
      <circle cx="145" cy="34" r="6" fill={beaconColor} />
      {beaconActive && (
        <>
          <circle cx="145" cy="34" r="13" fill="none" stroke={beaconColor} strokeOpacity="0.55" strokeWidth="1.4" strokeDasharray="3 3" />
          <circle cx="145" cy="34" r="20" fill="none" stroke={beaconColor} strokeOpacity="0.3" strokeWidth="1.2" />
        </>
      )}

      {/* Nilgai silhouette when deterrence guard active */}
      {(guardActive || sirenOn || strobeOn) && (
        <g transform="translate(232,126)" opacity="0.88">
          <path d="M10,36 L14,18 L24,6 L30,0 L34,8 L48,14 L52,36 M18,28 L18,44 M44,28 L44,44" stroke="#7c2d12" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <text x="6" y="56" fontSize="9.5" fontWeight="600" fill="#9a3412">
            {labels?.deterrence ?? "Guard target active"}
          </text>
        </g>
      )}

      {/* Telemetry readout tags */}
      <g transform="translate(212,24)">
        <text x="0" y="10" fontSize="12.5" fontWeight="700" fill="#0e1f18">
          {pole.name} · #{pole.nodeId}
        </text>
        {plot && (
          <text x="0" y="26" fontSize="10.5" fill="#4e6158">
            {plot.name.split(" · ")[0]} ({plot.crop})
          </text>
        )}
        <text x="0" y="46" fontSize="10.5" fill="#0e1f18">
          {labels?.battery ?? "Battery"}: {reading?.battery != null ? `${fmtNum(reading.battery, 2)} V` : pole.batteryV != null ? `${fmtNum(pole.batteryV, 2)} V` : "—"}
        </text>
        <text x="0" y="61" fontSize="10.5" fill="#0e1f18">
          15 cm: {reading?.soil15 != null ? `${fmtNum(reading.soil15, 0)}%` : "—"} · 45 cm:{" "}
          {reading?.soil45 != null ? `${fmtNum(reading.soil45, 0)}%` : "—"}
        </text>
        <text x="0" y="76" fontSize="10.5" fill={fault && fault !== "none" ? "#c83e2b" : "#4e6158"}>
          {fault && fault !== "none" ? fault : strobeOn || sirenOn ? (labels?.deterrence ?? "Deterrence firing") : (labels?.nominal ?? "Nominal twin")}
        </text>
      </g>
    </svg>
  );
}

export function PoleModel3D({
  pole,
  plot = null,
  reading = null,
  command = null,
  guardActive = false,
  sirenOn = Boolean(command?.siren),
  strobeOn = Boolean(command?.strobe),
  fault = null,
  compact = false,
  height = 280,
  labels,
}: PoleModel3DProps) {
  const lowBattery = Boolean(
    fault === "low-battery" || (reading?.battery !== null && reading?.battery !== undefined && reading.battery < 3.5),
  );

  return (
    <Canvas3DBox
      height={height}
      label={`${pole.name} interactive 3D view`}
      labels={labels}
      fallback={
        <PoleModelFallback
          pole={pole}
          plot={plot}
          reading={reading}
          command={command}
          guardActive={guardActive}
          sirenOn={sirenOn}
          strobeOn={strobeOn}
          fault={fault}
          labels={labels}
        />
      }
      renderWebGL={() => (
        <PoleModelScene
          valveOpen={command?.valve === "open" || pole.valve === "open"}
          guardActive={guardActive}
          sirenOn={sirenOn}
          strobeOn={strobeOn}
          fault={fault}
          lowBattery={lowBattery}
          compact={compact}
        />
      )}
    />
  );
}
