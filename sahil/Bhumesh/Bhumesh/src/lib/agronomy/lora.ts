/**
 * LoRa time-on-air and duty cycle.
 *
 * Semtech SX1276 datasheet, section 4.1.1.7 (the standard formula used by every
 * LoRa calculator). We compute it rather than quote it, so the packet inspector
 * can show the arithmetic for any payload and spreading factor.
 */

export interface ToaParams {
  /** Spreading factor, 7–12. */
  sf: number;
  /** Bandwidth in kHz: 125, 250 or 500. */
  bandwidthKhz: number;
  payloadBytes: number;
  /** Coding rate 1 = 4/5, 2 = 4/6, 3 = 4/7, 4 = 4/8. */
  codingRate?: 1 | 2 | 3 | 4;
  preambleSymbols?: number;
  explicitHeader?: boolean;
  crc?: boolean;
  /** Low-data-rate optimisation. Defaults on for SF11/SF12 at 125 kHz. */
  lowDataRateOptimize?: boolean;
}

export interface ToaResult {
  symbolMs: number;
  preambleMs: number;
  payloadSymbols: number;
  payloadMs: number;
  totalMs: number;
  formula: string;
}

export const LORA_BANDWIDTHS_KHZ = [125, 250, 500] as const;
export const LORA_SF = [7, 8, 9, 10, 11, 12] as const;

export function timeOnAir(params: ToaParams): ToaResult {
  const sf = clampInt(params.sf, 7, 12);
  const bw = params.bandwidthKhz > 0 ? params.bandwidthKhz : 125;
  const cr = params.codingRate ?? 1;
  const preamble = params.preambleSymbols ?? 8;
  const explicitHeader = params.explicitHeader ?? true;
  const crc = params.crc ?? true;
  const de =
    params.lowDataRateOptimize ?? (sf >= 11 && Math.round(bw) === 125);

  const symbolMs = (2 ** sf / (bw * 1000)) * 1000;
  const preambleMs = (preamble + 4.25) * symbolMs;

  const numerator =
    8 * params.payloadBytes - 4 * sf + 28 + 16 * (crc ? 1 : 0) - 20 * (explicitHeader ? 0 : 1);
  const denominator = 4 * (sf - (de ? 2 : 0));
  const blocks = Math.max(0, Math.ceil(numerator / denominator));
  const payloadSymbols = 8 + Math.max(0, blocks * (cr + 4));

  const payloadMs = payloadSymbols * symbolMs;
  return {
    symbolMs: round(symbolMs, 4),
    preambleMs: round(preambleMs, 3),
    payloadSymbols,
    payloadMs: round(payloadMs, 3),
    totalMs: round(preambleMs + payloadMs, 3),
    formula: `Tsym = 2^${sf}/${bw}k = ${round(symbolMs, 3)} ms; n_payload = 8 + max(ceil((${8 * params.payloadBytes} − ${4 * sf} + 28 + ${16 * (crc ? 1 : 0)} − ${20 * (explicitHeader ? 0 : 1)}) / ${denominator}), 0) × ${cr + 4} = ${payloadSymbols}`,
  };
}

/** The document's Table 8.1 comparison points, recomputed at 50 bytes. */
export function toaTable(payloadBytes = 50, bandwidthKhz = 125): { sf: number; ms: number; perHourAt1Pct: number }[] {
  return LORA_SF.map((sf) => {
    const ms = timeOnAir({ sf, bandwidthKhz, payloadBytes }).totalMs;
    return { sf, ms, perHourAt1Pct: maxFramesPerHour(ms, 0.01) };
  });
}

/** Frames per hour permitted by a duty cycle. */
export function maxFramesPerHour(toaMs: number, dutyCycle = 0.01): number {
  if (toaMs <= 0) return 0;
  return Math.floor((3_600_000 * dutyCycle) / toaMs);
}

/** Duty cycle actually consumed by a frame interval. */
export function dutyCycleUsed(toaMs: number, intervalMs: number): number {
  if (intervalMs <= 0) return 1;
  return toaMs / intervalMs;
}

/**
 * Link budget, dB. Not a substitute for a field survey, but it makes the
 * "how far does a pole reach" claim falsifiable instead of hand-waved.
 */
export function linkBudget(txPowerDbm = 14, rxSensitivityDbm = -137): number {
  return txPowerDbm - rxSensitivityDbm;
}

function clampInt(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(v)));
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
