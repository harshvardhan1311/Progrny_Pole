import { buildSeed } from "./seed";
import { buildSnapshot } from "./engine";
import type { FieldSnapshot } from "./types";

export const DEMO_MAP_HASH = "alerts-demo";

/** Presentation-only scenario. Never persisted or substituted into operational state. */
export function syntheticMapSnapshot(operational: FieldSnapshot): FieldSnapshot {
  const seed = buildSeed(new Date(operational.now));
  seed.diagnoses = [{ ...seed.diagnoses[0], id: "synthetic-map-source", expertNote: "Synthetic source-infection example, not evidence from any capture or field." }];
  const context = { plots: seed.plots, poles: seed.poles, farms: seed.farms, weather: seed.weather, diagnoses: seed.diagnoses, latest: {} };
  return { ...operational, ...context, ...buildSnapshot(context) };
}
