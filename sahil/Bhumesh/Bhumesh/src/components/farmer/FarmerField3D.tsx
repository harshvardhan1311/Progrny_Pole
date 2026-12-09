"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Box } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { fmtNum } from "@/lib/format";
import type { Plot, Pole, Reading, WaterDecision } from "@/lib/types";
import { probeWebGL } from "@/components/three/webgl";
import { ActionButton, Section, Sheet, Tag } from "./ui";

const LazyPoleModel3D = dynamic(
  () => import("@/components/three/PoleModel3D").then((m) => m.PoleModel3D),
  { ssr: false },
);

interface Props {
  lang: Lang;
  plot: Plot;
  pole: Pole | null;
  reading: Reading | null;
  decision: WaterDecision | null;
  valveOpen?: boolean;
}

/**
 * Pure isometric SVG field + subsurface horizon cutaway scaled strictly within 360 px
 * viewBox bounds so mobile layouts keep zero horizontal overflow and Node SSR renders crisp vector depth.
 */
export function FarmerField3D({
  lang,
  plot,
  pole,
  reading,
  decision,
  valveOpen = false,
}: Props) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const [canWebGL, setCanWebGL] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);

  useEffect(() => {
    setCanWebGL(probeWebGL());
  }, []);

  const rootZoneMm = Math.max(100, plot.rootZoneMm || 500);
  const tawMm = Math.max(1, decision?.tawMm ?? (plot.tawMm || 90));
  const storedMm = Math.max(0, Math.min(tawMm, decision?.storedMm ?? plot.storedMm));
  const madMm = Math.max(0, Math.min(tawMm, decision?.madMm ?? tawMm * 0.5));
  const storedFrac = storedMm / tawMm;
  const madFrac = madMm / tawMm;
  const irrigate = decision?.shouldIrrigate ?? storedMm < madMm;

  const blockH = rootZoneMm >= 550 ? 94 : 80;
  const blockTop = 68;
  const blockBottom = blockTop + blockH;
  const waterH = Math.max(6, Math.round(storedFrac * blockH));
  const waterTop = blockBottom - waterH;
  const madY = blockBottom - Math.round(madFrac * blockH);

  const y15 = blockTop + Math.min(0.86, 150 / Math.max(250, rootZoneMm)) * blockH;
  const y45 = blockTop + Math.min(0.92, 450 / Math.max(250, rootZoneMm)) * blockH;
  const cropStroke = plot.crop === "mustard" ? "#ca8a04" : plot.crop === "paddy" ? "#0d9488" : "#15803d";

  return (
    <Section
      title={tr("field3d.title")}
      hint={tr("field3d.subtitle", { depth: rootZoneMm })}
      aside={
        <Tag tone={irrigate ? "attention" : "positive"}>
          {tr("field3d.waterPct", { pct: Math.round(storedFrac * 100) })}
        </Tag>
      }
    >
      <div className="overflow-hidden rounded-xl border border-farmer-divider/80 bg-[#edf4ef] p-2">
        <svg
          viewBox="0 0 360 190"
          data-testid="farmer-field-3d"
          className="block h-auto w-full max-w-full select-none"
          role="img"
          aria-label={tr("field3d.title")}
        >
          {/* Isometric topsoil deck */}
          <polygon
            points="58,68 186,68 228,44 100,44"
            fill="#6f9c54"
            fillOpacity="0.88"
            stroke="#3f6212"
            strokeWidth="1.2"
          />

          {/* Stylized crop blades on top terrace */}
          {[88, 108, 128, 148, 168].map((cx) => (
            <path
              key={cx}
              d={`M${cx},61 Q${cx + 3},44 ${cx - 4},36 M${cx + 8},55 Q${cx + 12},39 ${cx + 5},31`}
              fill="none"
              stroke={cropStroke}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          ))}

          {/* Smart pole mast on back ridge */}
          <line x1="202" y1="50" x2="202" y2="12" stroke="#334155" strokeWidth="3" />
          <polygon points="190,14 214,8 218,16 194,22" fill="#1e3a8a" />
          <circle cx="202" cy="8" r="3.5" fill={pole?.status === "online" ? "#25b487" : "#d97706"} />

          {/* Front & side soil horizon faces */}
          <rect
            x="58"
            y={blockTop}
            width="128"
            height={blockH}
            fill="#9b734e"
            fillOpacity="0.45"
            stroke="#5b432e"
            strokeWidth="1.2"
          />
          <polygon
            points={`186,${blockTop} 228,44 228,${blockBottom - 24} 186,${blockBottom}`}
            fill="#7e5b3c"
            fillOpacity="0.65"
            stroke="#5b432e"
            strokeWidth="1.2"
          />

          {/* Saturation volume */}
          <rect
            x="60"
            y={waterTop}
            width="124"
            height={waterH}
            fill={irrigate ? "#d97706" : "#0284c7"}
            fillOpacity="0.54"
          />
          <polygon
            points={`186,${waterTop} 226,${waterTop - 22} 226,${blockBottom - 24} 186,${blockBottom}`}
            fill={irrigate ? "#d97706" : "#0284c7"}
            fillOpacity="0.38"
          />

          {/* MAD cutoff threshold */}
          <line
            x1="54"
            y1={madY}
            x2="190"
            y2={madY}
            stroke={irrigate ? "#c83e2b" : "#15803d"}
            strokeWidth="2"
            strokeDasharray="4 3"
          />

          {/* Dual capacitance probes (15 cm & 45 cm) */}
          <line x1="40" y1={y15} x2="88" y2={y15} stroke="#1e293b" strokeWidth="2.2" />
          <circle cx="88" cy={y15} r="3.4" fill="#0284c7" />
          <line x1="40" y1={y45} x2="88" y2={y45} stroke="#1e293b" strokeWidth="2.2" />
          <circle cx="88" cy={y45} r="3.4" fill="#0b6e4f" />

          {valveOpen && (
            <g fill="#0284c7">
              <circle cx="102" cy={blockTop + 14} r="2.8" />
              <circle cx="132" cy={blockTop + 26} r="2.8" />
              <circle cx="162" cy={blockTop + 18} r="2.8" />
            </g>
          )}

          {/* Right telemetry labels */}
          <g transform="translate(242,46)">
            <text x="0" y="14" fontSize="12" fontWeight="700" fill="#0e1f18">
              {fmtNum(storedMm, 0)} / {fmtNum(tawMm, 0)} mm
            </text>
            <text x="0" y="34" fontSize="11" fill="#0e1f18">
              {tr("field3d.probeShallow")}: {reading?.soil15 != null ? `${fmtNum(reading.soil15, 0)}%` : "—"}
            </text>
            <text x="0" y="52" fontSize="11" fill="#0e1f18">
              {tr("field3d.probeDeep")}: {reading?.soil45 != null ? `${fmtNum(reading.soil45, 0)}%` : "—"}
            </text>
            <text x="0" y="72" fontSize="11" fontWeight="600" fill={irrigate ? "#b45309" : "#0b6e4f"}>
              {tr("field3d.madLimit", { mm: fmtNum(madMm, 0) })}
            </text>
          </g>
        </svg>
      </div>

      {canWebGL && pole && (
        <div className="mt-3">
          <ActionButton tone="secondary" size="sm" onClick={() => setInspectOpen(true)}>
            <Box size={15} aria-hidden />
            {tr("field3d.inspectPole")}
          </ActionButton>
          <Sheet
            open={inspectOpen}
            title={pole.name}
            closeLabel={tr("field3d.closeInspect")}
            onClose={() => setInspectOpen(false)}
          >
            <LazyPoleModel3D
              pole={pole}
              plot={plot}
              reading={reading}
              command={{
                nodeId: pole.nodeId,
                siren: pole.siren,
                water: Boolean(valveOpen),
                valve: valveOpen ? "open" : "close",
                updatedAt: Date.now(),
              }}
              compact
              height={260}
              labels={{
                webgl: tr("field3d.webglLabel"),
                iso: tr("field3d.isoLabel"),
                orbitBtn: tr("field3d.orbitBtn"),
                isoBtn: tr("field3d.isoBtn"),
                valveOpen: tr("field3d.valveOpen"),
                valveClosed: tr("field3d.valveClosed"),
                battery: tr("field3d.battery"),
                nominal: tr("field3d.nominal"),
                deterrence: tr("field3d.deterrence"),
              }}
            />
          </Sheet>
        </div>
      )}
    </Section>
  );
}
