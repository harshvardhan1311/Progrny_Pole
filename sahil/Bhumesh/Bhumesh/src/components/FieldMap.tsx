"use client";

import { useMemo } from "react";
import type { FieldSnapshot } from "@/lib/types";
import { buildPlume, computeDecisions } from "@/lib/engine";
import { ellipsePath } from "@/lib/agronomy/wind";
import { cx } from "@/components/ui";
import { compass } from "@/lib/format";

export type MapMode = "plume" | "circle" | "both";

interface Props {
  snapshot: FieldSnapshot;
  mode: MapMode;
  selectedPlotId: string | null;
  onSelect?: (plotId: string) => void;
  className?: string;
}

/**
 * 1 km × 1 km Jammu field map showing parcels, smart poles, irrigation states,
 * and downwind disease dispersion geometry vs circular advisory baseline.
 */
export function FieldMap({ snapshot, mode, selectedPlotId, onSelect, className }: Props) {
  const plume = useMemo(
    () =>
      buildPlume({
        plots: snapshot.plots,
        farms: snapshot.farms,
        weather: snapshot.weather,
        diagnoses: snapshot.diagnoses,
      }),
    [snapshot.plots, snapshot.farms, snapshot.weather, snapshot.diagnoses],
  );

  const decisions = useMemo(
    () => computeDecisions(snapshot.plots, snapshot.poles, snapshot.latest, snapshot.weather),
    [snapshot.plots, snapshot.poles, snapshot.latest, snapshot.weather],
  );

  const plumeSet = new Set(plume?.plumeAffectedIds ?? []);
  const circleSet = new Set(plume?.circleAffectedIds ?? []);

  const arrow = useMemo(() => {
    const today = snapshot.weather.daily[snapshot.weather.daily.length - 1];
    if (!today) return { x: 0, y: 1, from: 0 };
    const bearing = ((today.windDirDeg + 180) % 360) * (Math.PI / 180);
    return { x: Math.sin(bearing), y: -Math.cos(bearing), from: today.windDirDeg };
  }, [snapshot.weather.daily]);

  return (
    <div className={cx("relative overflow-hidden rounded-xl border border-[#dce4df] bg-[#edf2ee]", className)}>
      <svg viewBox="0 0 1000 1000" className="block h-full w-full" role="img" aria-label="Village field map">
        <defs>
          <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M100 0H0V100" fill="none" stroke="#0e1f18" strokeOpacity="0.06" strokeWidth="1.25" />
          </pattern>
          <linearGradient id="plumeFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c83e2b" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#c83e2b" stopOpacity="0.06" />
          </linearGradient>
          <marker id="windHead" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#0284c7" />
          </marker>
        </defs>

        <rect width="1000" height="1000" fill="url(#grid)" />

        {/* Jammu irrigation canal */}
        <path
          d="M-20,742 C180,716 340,760 520,706 C700,652 860,690 1020,646"
          fill="none"
          stroke="#0284c7"
          strokeOpacity="0.45"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <text x="700" y="744" fontSize="15" fontWeight="500" fill="#0369a1" opacity="0.88" fontFamily="sans-serif">
          Jammu canal
        </text>

        {/* Access road */}
        <path d="M-20,140 L1020,196" fill="none" stroke="#0e1f18" strokeOpacity="0.14" strokeWidth="11" />
        <text x="40" y="122" fontSize="14" fontWeight="500" fill="#4e6158" fontFamily="sans-serif">
          Jammu–Akhnoor road
        </text>

        {/* Circular baseline ring */}
        {plume && (mode === "circle" || mode === "both") && (
          <g>
            <circle
              cx={plume.source.centroid.x}
              cy={plume.source.centroid.y}
              r={250}
              fill="none"
              stroke="#6c7f75"
              strokeWidth="2.5"
              strokeDasharray="12 10"
              opacity="0.85"
            />
            <text
              x={plume.source.centroid.x + 258}
              y={plume.source.centroid.y - 240}
              fontSize="14"
              fill="#4e6158"
              fontFamily="sans-serif"
            >
              Radius alert (baseline)
            </text>
          </g>
        )}

        {/* Downwind ellipse plume */}
        {plume && (mode === "plume" || mode === "both") && (
          <g>
            <path
              d={ellipsePath(plume.alert.ellipse)}
              fill="url(#plumeFill)"
              stroke="#c83e2b"
              strokeOpacity="0.62"
              strokeWidth="2.5"
              strokeDasharray="10 7"
            />
            <line
              x1={plume.alert.ellipse.sourceX}
              y1={plume.alert.ellipse.sourceY}
              x2={plume.alert.ellipse.cx}
              y2={plume.alert.ellipse.cy}
              stroke="#c83e2b"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeDasharray="4 8"
            />
          </g>
        )}

        {/* Neighbouring village parcels */}
        {snapshot.farms.map((farm) => {
          const inPlume = plumeSet.has(farm.id);
          const inCircle = circleSet.has(farm.id);
          return (
            <g key={farm.id}>
              <rect
                x={farm.point.x - 16}
                y={farm.point.y - 12}
                width={32}
                height={24}
                rx={5}
                fill={inPlume ? "#fef3c7" : "#ffffff"}
                stroke={inPlume ? "#c83e2b" : "#9db0a6"}
                strokeWidth={inPlume ? 2.5 : 1.5}
              />
              <text
                x={farm.point.x}
                y={farm.point.y + 34}
                fontSize="13"
                textAnchor="middle"
                fill="#4e6158"
                fontFamily="sans-serif"
              >
                {farm.name}
              </text>
              {inCircle && !inPlume && (
                <text x={farm.point.x} y={farm.point.y - 18} fontSize="12" textAnchor="middle" fill="#6c7f75">
                  circle-only
                </text>
              )}
              {inPlume && !inCircle && (
                <text x={farm.point.x} y={farm.point.y - 18} fontSize="12" fontWeight="600" textAnchor="middle" fill="#c83e2b">
                  downwind risk
                </text>
              )}
            </g>
          );
        })}

        {/* Monitored plots */}
        {snapshot.plots.map((plot) => {
          const decision = decisions.find((d) => d.plotId === plot.id);
          const selected = plot.id === selectedPlotId;
          const irrigate = decision?.shouldIrrigate;
          const points = plot.polygon.map((p) => `${p.x},${p.y}`).join(" ");
          const inPlume = plumeSet.has(plot.id) && plume?.source.id !== plot.id;
          return (
            <g
              key={plot.id}
              onClick={() => onSelect?.(plot.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect?.(plot.id);
                }
              }}
            >
              <polygon
                points={points}
                fill={irrigate ? "#fef3c7" : "#d9f0e4"}
                stroke={selected ? "#093d2d" : inPlume ? "#c83e2b" : "#0b6e4f"}
                strokeWidth={selected ? 5 : inPlume ? 4 : 2.5}
                strokeDasharray={inPlume ? "9 6" : undefined}
                opacity={0.96}
              />
              <text
                x={plot.centroid.x}
                y={plot.centroid.y - 5}
                textAnchor="middle"
                fontSize="19"
                fontWeight="700"
                fill="#0e1f18"
                fontFamily="sans-serif"
              >
                {plot.name.split(" · ")[0]}
              </text>
              <text
                x={plot.centroid.x}
                y={plot.centroid.y + 18}
                textAnchor="middle"
                fontSize="14"
                fill="#364a41"
                fontFamily="sans-serif"
              >
                {plot.crop} · {plot.farmer.split(" ")[0]}
              </text>
              <text
                x={plot.centroid.x}
                y={plot.centroid.y + 39}
                textAnchor="middle"
                fontSize="13"
                fontWeight="600"
                fill={irrigate ? "#b45309" : "#0b6e4f"}
                fontFamily="ui-monospace, monospace"
              >
                {irrigate ? "IRRIGATE" : "HOLD"}
              </text>
            </g>
          );
        })}

        {/* Smart poles */}
        {snapshot.poles.map((pole) => {
          const plot = snapshot.plots.find((p) => p.id === pole.plotId);
          if (!plot) return null;
          const x = plot.centroid.x + 34;
          const y = plot.centroid.y - 44;
          return (
            <g key={pole.id}>
              <circle cx={x} cy={y} r={8} fill={pole.mode === "live" ? "#0b6e4f" : "#d97706"} stroke="#ffffff" strokeWidth="2.5" />
              <text x={x + 13} y={y + 4} fontSize="12" fontWeight="600" fill="#364a41" fontFamily="ui-monospace, monospace">
                {pole.mode === "live" ? "ESP32" : "TWIN"}
              </text>
            </g>
          );
        })}

        {/* Plume source marker */}
        {plume && (
          <g>
            <circle cx={plume.alert.ellipse.sourceX} cy={plume.alert.ellipse.sourceY} r={14} fill="#c83e2b" opacity="0.16" />
            <circle cx={plume.alert.ellipse.sourceX} cy={plume.alert.ellipse.sourceY} r={6.5} fill="#c83e2b" />
          </g>
        )}

        {/* Wind direction compass badge */}
        <g transform="translate(94 104)">
          <circle r="48" fill="#ffffff" fillOpacity="0.92" stroke="#dce4df" strokeWidth="1.5" />
          <line
            x1={-arrow.x * 28}
            y1={-arrow.y * 28}
            x2={arrow.x * 28}
            y2={arrow.y * 28}
            stroke="#0284c7"
            strokeWidth="3.5"
            markerEnd="url(#windHead)"
          />
          <text x="0" y="-56" textAnchor="middle" fontSize="13.5" fontWeight="600" fill="#364a41" fontFamily="sans-serif">
            Wind {compass(arrow.from)} {Math.round(arrow.from)}°
          </text>
        </g>
      </svg>

      <div className="pointer-events-none absolute bottom-2.5 right-3 flex items-center gap-3 rounded-lg border border-[#dce4df] bg-white/92 px-2.5 py-1 text-[11px] font-medium text-ink-soft shadow-xs backdrop-blur-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-green-700" /> Hold
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-amber" /> Irrigate
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-rust" /> Plume
        </span>
        <span className="font-mono text-[10.5px] text-ink-faint">1 km</span>
      </div>
    </div>
  );
}
