"use client";

import dynamic from "next/dynamic";
import type { FieldSnapshot } from "@/lib/types";
import { buildPlume } from "@/lib/engine";
import type { MapMode } from "@/components/FieldMap";
import { Canvas3DBox } from "./Canvas3DBox";

const FieldDioramaScene = dynamic(() => import("./FieldDioramaScene"), { ssr: false });

export interface FieldDiorama3DProps {
  snapshot: FieldSnapshot;
  mode: MapMode;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
  height?: number;
}

function projectIso(x: number, y: number): [number, number] {
  const nx = (x - 500) / 500;
  const ny = (y - 500) / 500;
  return [220 + (nx - ny) * 145, 132 + (nx + ny) * 68];
}

function FieldDioramaFallback({
  snapshot,
  mode,
  selectedPlotId,
  onSelectPlot,
}: Pick<FieldDiorama3DProps, "snapshot" | "mode" | "selectedPlotId" | "onSelectPlot">) {
  const plume = buildPlume({
    plots: snapshot.plots,
    farms: snapshot.farms,
    weather: snapshot.weather,
    diagnoses: snapshot.diagnoses,
  });
  const canalPts = [
    projectIso(0, 742),
    projectIso(340, 755),
    projectIso(680, 668),
    projectIso(1000, 646),
  ]
    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(" ");

  const plate = [
    projectIso(60, 60),
    projectIso(940, 60),
    projectIso(940, 940),
    projectIso(60, 940),
  ]
    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(" ");

  const plumeEllipsePts = plume
    ? Array.from({ length: 24 }, (_, idx) => {
        const theta = (idx / 24) * Math.PI * 2;
        const rad = (plume.alert.ellipse.rotationDeg * Math.PI) / 180;
        const lx = Math.cos(theta) * plume.alert.ellipse.rx;
        const ly = Math.sin(theta) * plume.alert.ellipse.ry;
        const wx = plume.alert.ellipse.cx + lx * Math.cos(rad) - ly * Math.sin(rad);
        const wy = plume.alert.ellipse.cy + lx * Math.sin(rad) + ly * Math.cos(rad);
        const [sx, sy] = projectIso(wx, wy);
        return `${sx.toFixed(1)},${(sy - 4).toFixed(1)}`;
      }).join(" ")
    : null;

  const circlePts = plume
    ? Array.from({ length: 24 }, (_, idx) => {
        const theta = (idx / 24) * Math.PI * 2;
        const [sx, sy] = projectIso(
          plume.alert.ellipse.sourceX + Math.cos(theta) * 250,
          plume.alert.ellipse.sourceY + Math.sin(theta) * 250,
        );
        return `${sx.toFixed(1)},${(sy - 3).toFixed(1)}`;
      }).join(" ")
    : null;

  return (
    <svg
      viewBox="0 0 440 280"
      className="h-full w-full select-none"
      role="img"
      aria-label="Jammu 1 km field isometric twin"
    >
      <defs>
        <linearGradient id="iso-field-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eff6f1" />
          <stop offset="100%" stopColor="#dce9e0" />
        </linearGradient>
      </defs>
      <polygon points={plate} fill="url(#iso-field-bg)" stroke="#b5c9bd" strokeWidth="1.5" />
      <polyline points={canalPts} fill="none" stroke="#0284c7" strokeWidth="5.5" strokeLinecap="round" opacity="0.72" />
      {circlePts && (mode === "circle" || mode === "both") && (
        <polygon points={circlePts} fill="none" stroke="#0284c7" strokeWidth="1.4" strokeDasharray="4 3" opacity="0.65" />
      )}
      {plumeEllipsePts && (mode === "plume" || mode === "both") && (
        <polygon points={plumeEllipsePts} fill="#c83e2b" fillOpacity="0.22" stroke="#c83e2b" strokeOpacity="0.55" strokeWidth="1.3" />
      )}
      <text x="16" y="264" fontSize="11" fontWeight="600" fill="#0369a1">
        Jammu canal
      </text>

      {snapshot.plots.map((plot) => {
        const pts = plot.polygon
          .map((pt) => {
            const [sx, sy] = projectIso(pt.x, pt.y);
            return `${sx.toFixed(1)},${(sy - 5).toFixed(1)}`;
          })
          .join(" ");
        const [cx, cy] = projectIso(plot.centroid.x, plot.centroid.y);
        const active = plot.id === selectedPlotId;
        const fill = active ? "#169870" : plot.crop === "mustard" ? "#eab308" : plot.crop === "paddy" ? "#0d9488" : "#2e8b57";

        return (
          <g
            key={plot.id}
            onClick={() => onSelectPlot?.(plot.id)}
            style={{ cursor: onSelectPlot ? "pointer" : "default" }}
          >
            <polygon
              points={pts}
              fill={fill}
              fillOpacity={active ? 0.88 : 0.65}
              stroke={active ? "#07281e" : "#1f4d3c"}
              strokeWidth={active ? 2 : 1.1}
            />
            <line x1={cx} y1={cy - 5} x2={cx} y2={cy - 24} stroke="#334155" strokeWidth="2.2" />
            <circle cx={cx} cy={cy - 26} r={active ? 4.8 : 3.6} fill={active ? "#25b487" : "#d97706"} />
            <text x={cx + 8} y={cy - 22} fontSize="10" fontWeight="600" fill="#0e1f18">
              {plot.name.split(" · ")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function FieldDiorama3D({
  snapshot,
  mode,
  selectedPlotId,
  onSelectPlot,
  height = 380,
}: FieldDiorama3DProps) {
  return (
    <Canvas3DBox
      height={height}
      label="Interactive 3D Jammu field terrain"
      fallback={<FieldDioramaFallback snapshot={snapshot} mode={mode} selectedPlotId={selectedPlotId} onSelectPlot={onSelectPlot} />}
      renderWebGL={() => (
        <FieldDioramaScene
          snapshot={snapshot}
          mode={mode}
          selectedPlotId={selectedPlotId}
          onSelectPlot={onSelectPlot}
        />
      )}
    />
  );
}
