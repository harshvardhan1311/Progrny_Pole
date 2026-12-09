"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Box, Layers } from "lucide-react";
import { cx } from "@/components/ui";
import { ThreeErrorBoundary, probeWebGL } from "./webgl";

export interface Canvas3DLabels {
  webgl?: string;
  iso?: string;
  orbitBtn?: string;
  isoBtn?: string;
}

export interface Canvas3DBoxProps {
  height?: number;
  label: string;
  fallback: ReactNode;
  renderWebGL: () => ReactNode;
  allowToggle?: boolean;
  defaultMode?: "3d" | "2d";
  className?: string;
  badgeText?: string;
  labels?: Canvas3DLabels;
}

export function Canvas3DBox({
  height = 300,
  label,
  fallback,
  renderWebGL,
  allowToggle = true,
  defaultMode = "3d",
  className,
  badgeText,
  labels,
}: Canvas3DBoxProps) {
  const [webglSupported, setWebglSupported] = useState(false);
  const [mode, setMode] = useState<"3d" | "2d">(defaultMode);

  useEffect(() => {
    setWebglSupported(probeWebGL());
  }, []);

  const showWebGL = webglSupported && mode === "3d";

  return (
    <div
      role="region"
      aria-label={label}
      style={{ minHeight: height }}
      className={cx(
        "relative overflow-hidden rounded-xl border border-[#dce4df] bg-gradient-to-b from-[#edf4ef] to-[#e4ede8]",
        className,
      )}
    >
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-[#dce4df] bg-white/90 px-2 py-0.5 text-[10.5px] font-medium text-ink-soft backdrop-blur-xs">
          {showWebGL ? (
            <>
              <Box size={11} className="text-green-800" />
              {labels?.webgl ?? "3D WebGL"}
            </>
          ) : (
            <>
              <Layers size={11} className="text-green-800" />
              {badgeText ?? labels?.iso ?? "Isometric twin"}
            </>
          )}
        </span>
      </div>

      {webglSupported && allowToggle && (
        <div
          className="absolute right-2.5 top-2.5 z-10 flex overflow-hidden rounded-lg border border-[#dce4df] bg-white/95 shadow-xs backdrop-blur-xs"
          role="group"
          aria-label={label}
        >
          <button
            type="button"
            onClick={() => setMode("3d")}
            className={cx(
              "px-2 py-1 text-[10.5px] font-medium transition",
              mode === "3d" ? "bg-green-800 text-white" : "text-ink-soft hover:bg-paper-2",
            )}
          >
            {labels?.orbitBtn ?? "3D Orbit"}
          </button>
          <button
            type="button"
            onClick={() => setMode("2d")}
            className={cx(
              "px-2 py-1 text-[10.5px] font-medium transition",
              mode === "2d" ? "bg-green-800 text-white" : "text-ink-soft hover:bg-paper-2",
            )}
          >
            {labels?.isoBtn ?? "Isometric"}
          </button>
        </div>
      )}

      {showWebGL ? (
        <ThreeErrorBoundary fallback={fallback}>
          <div style={{ height }} className="w-full">
            {renderWebGL()}
          </div>
        </ThreeErrorBoundary>
      ) : (
        <div style={{ minHeight: height }} className="flex w-full items-center justify-center">
          {fallback}
        </div>
      )}
    </div>
  );
}
