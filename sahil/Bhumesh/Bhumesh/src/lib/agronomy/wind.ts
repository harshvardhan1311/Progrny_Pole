/**
 * Wind-borne disease spread geometry.
 *
 * Rust and blast spores travel downwind. A circular "1 km radius" alert is the
 * baseline every existing advisory service uses; it is also wrong, because it
 * ignores both wind direction and the fact that a plume is elongated.
 *
 * Coordinates are local metres on the village map: x east, y south (SVG
 * convention, so the geometry can be drawn without a flip).
 */

export interface MapPoint {
  x: number;
  y: number;
}

export interface WindEllipse {
  /** Plume centre — offset downwind of the source, not the source itself. */
  cx: number;
  cy: number;
  /** Downwind semi-axis, m. */
  rx: number;
  /** Crosswind semi-axis, m. */
  ry: number;
  /** SVG rotation in degrees, clockwise, with rx as the major axis. */
  rotationDeg: number;
  /** The infected plot the plume originates from. */
  sourceX: number;
  sourceY: number;
}

/** Direction the wind is blowing *towards*, degrees clockwise from north. */
export function downwindBearing(windFromDeg: number): number {
  return ((windFromDeg % 360) + 180) % 360;
}

/** Compass label for a bearing. */
export function bearingLabel(bearingDeg: number): string {
  const labels = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return labels[Math.round((((bearingDeg % 360) + 360) % 360) / 22.5) % 16];
}

/**
 * Build the downwind plume ellipse for a source plot.
 *
 * The plume lengthens with wind speed (more advection, less diffusion) and
 * narrows slightly (less lateral mixing). Calm air produces a near-circle,
 * which is the correct physical limit.
 */
export function windEllipse(
  origin: MapPoint,
  windFromDeg: number,
  speedKmh: number,
): WindEllipse {
  const speed = Math.max(0, speedKmh);
  const bearing = downwindBearing(windFromDeg);
  const downwind = 40 + 22 * speed;
  const crosswind = 45 + 2 * speed;
  const unit = downwindVector(bearing);
  // Shift the centre downwind so the plume begins at the source and does not
  // pretend that spores travel upwind. It then reaches 1.6 × rx downwind.
  const offset = 0.6 * downwind;
  return {
    cx: round(origin.x + unit.x * offset, 1),
    cy: round(origin.y + unit.y * offset, 1),
    rx: round(downwind, 1),
    ry: round(crosswind, 1),
    rotationDeg: round(bearing - 90, 1),
    sourceX: origin.x,
    sourceY: origin.y,
  };
}

/** The circular baseline advisory, for the honest side-by-side comparison. */
export function circleBaseline(origin: MapPoint, radiusM = 120): WindEllipse {
  return {
    cx: origin.x,
    cy: origin.y,
    rx: radiusM,
    ry: radiusM,
    rotationDeg: 0,
    sourceX: origin.x,
    sourceY: origin.y,
  };
}

/** Normalised radial coordinate: <= 1 is inside the ellipse. */
export function ellipseRadius(point: MapPoint, ellipse: WindEllipse): number {
  const theta = (ellipse.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const dx = point.x - ellipse.cx;
  const dy = point.y - ellipse.cy;
  // Project onto the major (rx) and minor (ry) axes.
  const u = dx * cos + dy * sin;
  const v = -dx * sin + dy * cos;
  return Math.sqrt((u / ellipse.rx) ** 2 + (v / ellipse.ry) ** 2);
}

export function pointInEllipse(point: MapPoint, ellipse: WindEllipse): boolean {
  return ellipseRadius(point, ellipse) <= 1;
}

/** Distance between two map points, metres. */
export function distanceM(a: MapPoint, b: MapPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Compass bearing from a to b, degrees from north. */
export function bearingBetween(a: MapPoint, b: MapPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // y is south-positive, so north is -dy.
  return round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360, 1);
}

export type AlertTier = "watch" | "alert";

/**
 * Tier from exposure. Inside 60% of the plume radius and a moving wind is an
 * alert; the outer plume is a watch.
 */
export function tierForExposure(
  radial: number,
  speedKmh: number,
  diseasePressure = 1,
): AlertTier {
  const inner = 0.6;
  if (radial <= inner && speedKmh >= 6 && diseasePressure >= 0.5) return "alert";
  return "watch";
}

export interface PlumeRecipient {
  id: string;
  point: MapPoint;
  radial: number;
  distanceM: number;
  tier: AlertTier;
}

export function plumeRecipients(
  ellipse: WindEllipse,
  candidates: { id: string; point: MapPoint }[],
  speedKmh: number,
): PlumeRecipient[] {
  return candidates
    .map((c) => {
      const radial = ellipseRadius(c.point, ellipse);
      return {
        id: c.id,
        point: c.point,
        radial: round(radial, 3),
        distanceM: round(
          distanceM({ x: ellipse.sourceX, y: ellipse.sourceY }, c.point),
          0,
        ),
        tier: tierForExposure(radial, speedKmh),
      };
    })
    .filter((c) => c.radial <= 1.35)
    .sort((a, b) => a.radial - b.radial);
}

/** SVG path for the ellipse, so the map needs no transform attribute. */
export function ellipsePath(e: WindEllipse, steps = 72): string {
  const theta = (e.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const u = e.rx * Math.cos(t);
    const v = e.ry * Math.sin(t);
    pts.push(`${round(e.cx + u * cos - v * sin, 1)},${round(e.cy + u * sin + v * cos, 1)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Downwind unit vector, for drawing the wind arrow. */
export function downwindVector(bearingDeg: number): MapPoint {
  const r = (bearingDeg * Math.PI) / 180;
  return { x: Math.sin(r), y: -Math.cos(r) };
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
