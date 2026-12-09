/**
 * Reference evapotranspiration.
 *
 * Primary method: FAO-56 Penman–Monteith (Allen et al., 1998), daily step.
 * Fallback: Hargreaves–Samani (1985) when solar radiation is unavailable.
 *
 * Every intermediate term is returned so the dashboard can show the
 * calculation tape rather than a magic number.
 */

export interface Et0Input {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  tMax: number;
  tMin: number;
  /** Relative humidity at the daily max/min temperature, %. */
  rhMax: number;
  rhMin: number;
  /** Wind speed at `windHeightM` (default 10 m), m/s. */
  windMs: number;
  /** Incoming shortwave solar radiation, MJ m-2 day-1. */
  rsMj?: number;
  /** Rainfall, mm. Not used by ET0 but carried through. */
  rainMm?: number;
}

export interface Et0Options {
  latitudeDeg?: number;
  elevationM?: number;
  /** Height at which wind was measured. */
  windHeightM?: number;
  albedo?: number;
}

export interface Et0Parts {
  tMean: number;
  es: number;
  ea: number;
  vpd: number;
  delta: number;
  gamma: number;
  u2: number;
  ra: number;
  rso: number;
  rns: number;
  rnl: number;
  rn: number;
  rsRso: number;
  daylightHours: number;
  doy: number;
}

export interface Et0Result {
  et0Mm: number;
  method: "fao56" | "hargreaves";
  parts: Et0Parts;
  warnings: string[];
}

const STEFAN_BOLTZMANN = 4.903e-9; // MJ K-4 m-2 day-1
const SOLAR_CONSTANT = 0.082; // MJ m-2 min-1

export const JAMMU = { latitudeDeg: 32.7266, elevationM: 327 };

export function dayOfYear(iso: string): number {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  return Math.floor((d.getTime() - start) / 86_400_000);
}

/** Saturation vapour pressure, kPa. FAO-56 Eq. 11. */
export function saturationVapourPressure(tC: number): number {
  return 0.6108 * Math.exp((17.27 * tC) / (tC + 237.3));
}

/** Slope of the saturation vapour pressure curve, kPa/°C. FAO-56 Eq. 13. */
export function slopeVapourPressure(tC: number): number {
  const es = saturationVapourPressure(tC);
  return (4098 * es) / (tC + 237.3) ** 2;
}

/** Psychrometric constant, kPa/°C. FAO-56 Eq. 8. */
export function psychrometricConstant(elevationM: number): number {
  const pressure = 101.3 * ((293 - 0.0065 * elevationM) / 293) ** 5.26;
  return 0.000665 * pressure;
}

/** Extraterrestrial radiation Ra, MJ m-2 day-1. FAO-56 Eq. 21. */
export function extraterrestrialRadiation(
  latitudeDeg: number,
  doy: number,
): number {
  const phi = (latitudeDeg * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const decl = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const arg = Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(decl)));
  const ws = Math.acos(arg);
  return (
    ((24 * 60) / Math.PI) *
    SOLAR_CONSTANT *
    dr *
    (ws * Math.sin(phi) * Math.sin(decl) +
      Math.cos(phi) * Math.cos(decl) * Math.sin(ws))
  );
}

/** Daylight hours, h. FAO-56 Eq. 34. */
export function daylightHours(latitudeDeg: number, doy: number): number {
  const phi = (latitudeDeg * Math.PI) / 180;
  const decl = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const arg = Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(decl)));
  return (24 / Math.PI) * Math.acos(arg);
}

/** Convert wind measured at height h to the 2 m reference height. FAO-56 Eq. 47. */
export function windAt2m(windMs: number, heightM = 10): number {
  if (heightM === 2) return windMs;
  return windMs * (4.87 / Math.log(67.8 * heightM - 5.42));
}

/** FAO-56 Penman–Monteith daily reference evapotranspiration, mm/day. */
export function penmanMonteith(
  input: Et0Input,
  options: Et0Options = {},
): Et0Result {
  const latitudeDeg = options.latitudeDeg ?? JAMMU.latitudeDeg;
  const elevationM = options.elevationM ?? JAMMU.elevationM;
  const windHeightM = options.windHeightM ?? 10;
  const albedo = options.albedo ?? 0.23;
  const warnings: string[] = [];

  const doy = dayOfYear(input.date);
  const tMean = (input.tMax + input.tMin) / 2;
  const es = (saturationVapourPressure(input.tMax) + saturationVapourPressure(input.tMin)) / 2;
  const ea =
    (saturationVapourPressure(input.tMin) * (input.rhMax / 100) +
      saturationVapourPressure(input.tMax) * (input.rhMin / 100)) /
    2;
  const vpd = Math.max(0, es - ea);
  const delta = slopeVapourPressure(tMean);
  const gamma = psychrometricConstant(elevationM);
  const u2 = Math.max(0, windAt2m(input.windMs, windHeightM));
  const ra = extraterrestrialRadiation(latitudeDeg, doy);
  const rso = (0.75 + 2e-5 * elevationM) * ra;
  const dl = daylightHours(latitudeDeg, doy);

  const rs = input.rsMj;
  const parts: Et0Parts = {
    tMean,
    es,
    ea,
    vpd,
    delta,
    gamma,
    u2,
    ra,
    rso,
    rns: 0,
    rnl: 0,
    rn: 0,
    rsRso: 0,
    daylightHours: dl,
    doy,
  };

  if (rs === undefined || !Number.isFinite(rs) || rs <= 0) {
    warnings.push("Solar radiation missing — Hargreaves–Samani fallback used.");
    const h = hargreavesEt0(input, { latitudeDeg });
    return { et0Mm: h, method: "hargreaves", parts, warnings };
  }

  const rns = (1 - albedo) * rs;
  const rsRso = rso > 0 ? Math.min(1, Math.max(0, rs / rso)) : 0.5;
  const tMaxK = input.tMax + 273.16;
  const tMinK = input.tMin + 273.16;
  const rnl =
    STEFAN_BOLTZMANN *
    ((tMaxK ** 4 + tMinK ** 4) / 2) *
    (0.34 - 0.14 * Math.sqrt(Math.max(0, ea))) *
    (1.35 * rsRso - 0.35);
  const rn = rns - rnl;
  const g = 0; // daily timestep: soil heat flux is negligible

  const numerator = 0.408 * delta * (rn - g) + gamma * (900 / (tMean + 273)) * u2 * vpd;
  const denominator = delta + gamma * (1 + 0.34 * u2);
  let et0 = numerator / denominator;

  if (rs > rso * 1.05) {
    warnings.push("Measured Rs exceeds clear-sky Rso — check the radiation sensor.");
  }
  if (!Number.isFinite(et0) || et0 < 0) {
    warnings.push("Negative or non-finite ET0 clamped to zero.");
    et0 = 0;
  }

  parts.rns = rns;
  parts.rnl = rnl;
  parts.rn = rn;
  parts.rsRso = rsRso;

  return { et0Mm: round(et0, 3), method: "fao56", parts, warnings };
}

/** Hargreaves–Samani ET0, mm/day. */
export function hargreavesEt0(
  input: Pick<Et0Input, "date" | "tMax" | "tMin">,
  options: { latitudeDeg?: number } = {},
): number {
  const latitudeDeg = options.latitudeDeg ?? JAMMU.latitudeDeg;
  const doy = dayOfYear(input.date);
  const ra = extraterrestrialRadiation(latitudeDeg, doy);
  const tMean = (input.tMax + input.tMin) / 2;
  const range = Math.max(0, input.tMax - input.tMin);
  const value = 0.0023 * (tMean + 17.8) * Math.sqrt(range) * ra * 0.408;
  return round(Math.max(0, value), 3);
}

/**
 * Convenience wrapper used by the dashboard: Penman–Monteith when radiation
 * is present, Hargreaves otherwise. Returns the ET0 in mm/day.
 */
export function referenceEt0(input: Et0Input, options: Et0Options = {}): Et0Result {
  return penmanMonteith(input, options);
}

export function round(value: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
