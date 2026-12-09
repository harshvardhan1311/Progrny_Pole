"use client";

import { useEffect, useRef, useState } from "react";
import type { Advice, Crop, Diagnosis, Plot, Season } from "@/lib/types";
import { fertiliserRecommendation } from "@/lib/agronomy/stcr";
import { POTENTIAL_YIELD_THA, simulateSeason } from "@/lib/agronomy/yield";
import { Badge, Meter, Panel, Stat, cx } from "@/components/ui";
import { fmtNum } from "@/lib/format";
import { formatFieldCode } from "./dashboardModel";

export const DEFAULT_ETC_BY_CROP: Record<Crop, number> = {
  wheat: 430,
  mustard: 310,
  paddy: 620,
};

export function defaultEtcForCrop(crop: Crop): number {
  return DEFAULT_ETC_BY_CROP[crop] ?? 430;
}

export interface YieldScenarioState {
  waterSupplyMm: number;
  heatDays: number;
  diseasePressurePct: number;
}

export function buildFieldDossierPayload({
  plot,
  seasons,
  advice,
  diagnoses,
  waterSupplyMm,
  heatDays,
  diseasePressurePct,
}: {
  plot: Plot;
  seasons: Season[];
  advice: Advice[];
  diagnoses: Diagnosis[];
  waterSupplyMm: number;
  heatDays: number;
  diseasePressurePct: number;
}) {
  const etcSeasonMm = defaultEtcForCrop(plot.crop);
  const sim = simulateSeason({
    crop: plot.crop,
    etcSeasonMm,
    waterSupplyMm,
    heatDays,
    diseasePressure: Math.max(0, Math.min(1, diseasePressurePct / 100)),
  });
  return {
    exportedAt: new Date().toISOString(),
    fieldId: formatFieldCode(plot),
    plot,
    fertiliser: fertiliserRecommendation(plot.soilCard, plot.crop, 45, plot.areaHa),
    seasons,
    advice,
    diagnoses,
    fao33Simulation: {
      etcSeasonMm,
      waterSupplyMm,
      heatDays,
      diseasePressurePct,
      ...sim,
    },
  };
}

interface Props {
  plot: Plot;
  seasons: Season[];
  onScenarioChange?: (scenario: YieldScenarioState) => void;
}

export function YieldSimulatorPanel({ plot, seasons, onScenarioChange }: Props) {
  const etcSeasonMm = defaultEtcForCrop(plot.crop);
  const current = seasons.find((s) => !s.harvestDate);
  const defaultWater = Math.min(
    800,
    Math.max(
      140,
      Math.round(
        (current?.waterM3 && plot.areaHa > 0 ? (current.waterM3 * 1000) / (plot.areaHa * 10_000) : 0) + 260,
      ),
    ),
  );
  const defaultDisease = Math.min(100, (current?.diseaseEvents ?? 0) * 28);

  const [waterSupplyMm, setWaterSupplyMm] = useState(defaultWater);
  const [heatDays, setHeatDays] = useState(2);
  const [diseasePressurePct, setDiseasePressurePct] = useState(defaultDisease);
  const onChangeRef = useRef(onScenarioChange);

  useEffect(() => {
    onChangeRef.current = onScenarioChange;
  }, [onScenarioChange]);

  useEffect(() => {
    setWaterSupplyMm(defaultWater);
    setHeatDays(2);
    setDiseasePressurePct(defaultDisease);
  }, [plot.id, defaultWater, defaultDisease]);

  useEffect(() => {
    onChangeRef.current?.({ waterSupplyMm, heatDays, diseasePressurePct });
  }, [waterSupplyMm, heatDays, diseasePressurePct]);

  const sim = simulateSeason({
    crop: plot.crop,
    etcSeasonMm,
    waterSupplyMm,
    heatDays,
    diseasePressure: diseasePressurePct / 100,
  });

  const potential = POTENTIAL_YIELD_THA[plot.crop];

  return (
    <Panel
      title="Interactive FAO-33 yield sensitivity"
      subtitle={`Crop ETc baseline ${etcSeasonMm} mm · Ky sensitivity twin`}
      badge={<Badge kind="sim">Simulated FAO-33 sensitivity — not a yield guarantee</Badge>}
      dense
    >
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <label htmlFor="fao-water-slider" className="font-medium text-ink">
                Seasonal water supply (rain + irrigation)
              </label>
              <span className="tabular font-mono font-semibold text-green-800">{waterSupplyMm} mm</span>
            </div>
            <input
              id="fao-water-slider"
              type="range"
              min={100}
              max={800}
              step={10}
              value={waterSupplyMm}
              onChange={(e) => setWaterSupplyMm(Number(e.target.value))}
              className="w-full accent-[#0b6e4f]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <label htmlFor="fao-heat-slider" className="font-medium text-ink">
                Terminal heat stress days (grain filling)
              </label>
              <span className="tabular font-mono font-semibold text-amber">{heatDays} days</span>
            </div>
            <input
              id="fao-heat-slider"
              type="range"
              min={0}
              max={10}
              step={1}
              value={heatDays}
              onChange={(e) => setHeatDays(Number(e.target.value))}
              className="w-full accent-[#d97706]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <label htmlFor="fao-disease-slider" className="font-medium text-ink">
                Canopy disease pressure
              </label>
              <span className="tabular font-mono font-semibold text-rust">{diseasePressurePct}%</span>
            </div>
            <input
              id="fao-disease-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={diseasePressurePct}
              onChange={(e) => setDiseasePressurePct(Number(e.target.value))}
              className="w-full accent-[#c83e2b]"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-[#dce4df] bg-paper/75 p-3">
          <div className="grid grid-cols-2 gap-3">
            <Stat
              label="Simulated yield"
              value={fmtNum(sim.yieldTHa, 2)}
              unit="t/ha"
              tone={sim.totalLossPct > 25 ? "rust" : sim.totalLossPct > 10 ? "amber" : "green"}
            />
            <Stat
              label="District ceiling"
              value={fmtNum(potential, 2)}
              unit="t/ha"
              hint={`Combined loss ${fmtNum(sim.totalLossPct, 1)}%`}
            />
          </div>

          <div className="space-y-2 border-t border-[#e6ece8] pt-2.5">
            {sim.components.map((comp) => (
              <div key={comp.label}>
                <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                  <span className="text-ink-soft">{comp.label}</span>
                  <span className={cx("tabular font-medium", comp.lossPct > 15 ? "text-rust" : "text-ink")}>
                    −{fmtNum(comp.lossPct, 1)}%
                  </span>
                </div>
                <Meter value={comp.lossPct} max={50} tone={comp.lossPct > 15 ? "rust" : comp.lossPct > 0 ? "amber" : "green"} height={5} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
