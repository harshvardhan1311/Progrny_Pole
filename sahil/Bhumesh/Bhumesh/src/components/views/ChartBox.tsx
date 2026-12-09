"use client";

import { useEffect, useState, type ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

/**
 * SSR-safe Recharts host: renders an explicit-height placeholder during SSR /
 * initial hydration and mounts `<ResponsiveContainer>` only on the client so
 * Node render checks and zero-width container transitions never log warnings.
 */
export function ChartBox({
  height,
  label,
  children,
  className = "",
}: {
  height: number;
  label: string;
  children: ReactElement;
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div
      className={`w-full min-w-0 ${className}`.trim()}
      style={{ height: `${height}px` }}
      role="region"
      aria-label={label}
    >
      {mounted ? (
        <ResponsiveContainer width="100%" height={height} minWidth={0}>
          {children}
        </ResponsiveContainer>
      ) : (
        <div className="h-full w-full rounded-lg bg-paper-2/60" aria-hidden />
      )}
    </div>
  );
}
