/**
 * START freshness limits shared by the server gate and the farmer UI.
 *
 * The server (`requireFreshInput` in `store.ts`) is the authoritative START
 * gate: an input older than `MAX_START_INPUT_AGE_MS` (or further ahead than
 * `FUTURE_TOLERANCE_MS`) is rejected with code `stale-input`. Clients import
 * these values so the two sides cannot drift; never re-declare them locally.
 */
export const MAX_START_INPUT_AGE_MS = 5 * 60_000;
export const FUTURE_TOLERANCE_MS = 5_000;
