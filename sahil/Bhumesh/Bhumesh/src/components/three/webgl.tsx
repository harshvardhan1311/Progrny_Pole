"use client";

import React from "react";

/**
 * Silently probes WebGL support without emitting console warnings/errors in headless
 * environments. Passing `?webgl=1` permits software rasterizers (e.g., SwiftShader
 * during automated verification), whereas default checks require non-emulated speed
 * so no-GPU browsers fall back cleanly to crisp Isometric SVG twins.
 */
export function probeWebGL(search?: string): boolean {
  if (typeof document === "undefined") return false;
  const qs = search ?? (typeof window !== "undefined" ? window.location.search : "");
  const webglParam = new URLSearchParams(qs.startsWith("?") ? qs : `?${qs}`).get("webgl");
  if (webglParam === "0") return false;
  const forceSoftware = webglParam === "1";
  try {
    const canvas = document.createElement("canvas");
    const attrs: WebGLContextAttributes = forceSoftware
      ? { powerPreference: "default" }
      : { failIfMajorPerformanceCaveat: true };
    const gl = canvas.getContext("webgl2", attrs) ?? canvas.getContext("webgl", attrs);
    if (!gl || typeof gl.getParameter !== "function") return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class ThreeErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Fallback handles recovery silently without polluting console logs.
  }

  render(): React.ReactNode {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
