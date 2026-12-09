"use client";

import { useMemo, useState } from "react";
import type { FieldSnapshot } from "@/lib/types";
import { buildPlume } from "@/lib/engine";
import { FieldMap, type MapMode } from "@/components/FieldMap";
import { Badge, Chip, Panel, Stat, cx } from "@/components/ui";
import { compass, fmtNum } from "@/lib/format";
import { syntheticMapSnapshot } from "@/lib/demo-map";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot: (id: string) => void;
  syntheticScenario?: boolean;
}

export function AlertsView({ snapshot: operationalSnapshot, selectedPlotId, onSelectPlot, syntheticScenario = false }: Props) {
  const snapshot = useMemo(
    () => (syntheticScenario ? syntheticMapSnapshot(operationalSnapshot) : operationalSnapshot),
    [operationalSnapshot, syntheticScenario],
  );
  const [mode, setMode] = useState<MapMode>("both");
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

  if (!plume) {
    return (
      <Panel
        title="No active disease evidence"
        subtitle="Healthy, unknown, or abstained leaf classifications suspend active plume alerts"
      >
        <p className="text-[13px] text-ink-soft">No disease plume is active without compatible leaf evidence.</p>
        <a
          href="#alerts-demo"
          className="mt-2 inline-block text-[12.5px] font-medium text-green-800 underline underline-offset-4 hover:text-green-700"
        >
          Open a labelled synthetic map scenario instead →
        </a>
      </Panel>
    );
  }

  const nameOf = (id: string) =>
    snapshot.plots.find((p) => p.id === id)?.name ??
    snapshot.farms.find((f) => f.id === id)?.name ??
    id;
  const farmerOf = (id: string) =>
    snapshot.plots.find((p) => p.id === id)?.farmer ??
    snapshot.farms.find((f) => f.id === id)?.farmer ??
    "—";

  const plumeIds = new Set(plume.plumeAffectedIds);
  const circleIds = new Set(plume.circleAffectedIds);
  const missed = plume.plumeAffectedIds.filter((id) => !circleIds.has(id));
  const falsePositives = plume.circleAffectedIds.filter((id) => !plumeIds.has(id));

  return (
    <div className="flex flex-col gap-3.5">
      {syntheticScenario && (
        <Panel
          title="Synthetic map scenario"
          subtitle="Presentation-only comparison, independent of operational leaf diagnoses"
          badge={<Badge kind="sim">all inputs synthetic</Badge>}
        >
          <p className="text-[12.5px] text-ink-soft">
            Farms, weather/wind profile and the source-infection example are synthetic. Ellipse/circle overlap is not confirmed exposure. This scenario does not restore disease evidence, create operational alerts or send commands.
          </p>
          <a href="#alerts" className="mt-1.5 inline-block text-[12px] font-medium text-green-800 underline underline-offset-4">
            Return to operational evidence →
          </a>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel dense title="Wind vector">
          <Stat
            label="Direction"
            value={`${compass(plume.alert.windDirDeg)} ${Math.round(plume.alert.windDirDeg)}°`}
            hint={`Blowing toward ${compass(plume.bearing)}`}
          />
        </Panel>
        <Panel dense title="Plume stretch">
          <Stat label="Downwind" value={fmtNum(plume.alert.ellipse.rx * 1.6, 0)} unit="m" hint={`Crosswind ${fmtNum(plume.alert.ellipse.ry, 0)} m`} />
        </Panel>
        <Panel dense title="Radius baseline">
          <Stat label="Circle overlaps" value={plume.circleAffectedIds.length} hint={`Of ${snapshot.farms.length + snapshot.plots.length - 1} parcels`} tone="amber" />
        </Panel>
        <Panel dense title="Downwind advisory">
          <Stat label="Plume overlaps" value={plume.plumeAffectedIds.length} hint={`${missed.length} downwind-only · ${falsePositives.length} circle-only`} tone="green" />
        </Panel>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Plume vs radius"
          subtitle={`${plume.alert.synthetic ? "Synthetic seed scenario" : "Unverified model signal"}: ${plume.alert.diseaseLabel} at ${nameOf(plume.source.id)}`}
          badge={<Badge kind="sim">village geometry</Badge>}
          actions={
            <div className="flex overflow-hidden rounded-lg border border-[#dce4df]">
              {(["plume", "circle", "both"] as MapMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cx(
                    "px-2.5 py-1 text-[11px] font-medium capitalize",
                    mode === m ? "bg-green-800 text-white" : "bg-white text-ink-soft hover:bg-paper-2",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          }
          bodyClassName="p-2.5"
        >
          <FieldMap snapshot={snapshot} mode={mode} selectedPlotId={selectedPlotId} onSelect={onSelectPlot} className="h-[clamp(320px,50vh,500px)]" />
        </Panel>

        <div className="flex flex-col gap-3.5">
          <Panel title="Compatible crop candidates" subtitle="Ranked by radial distance inside wind cone" dense>
            <ul className="space-y-2">
              {plume.recipients.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 border-b border-[#edf2ef] pb-2 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium text-ink">{nameOf(r.id)}</div>
                    <div className="truncate text-[11px] text-ink-soft">
                      {farmerOf(r.id)} · {fmtNum(r.distanceM, 0)} m · radial {fmtNum(r.radial, 2)}
                    </div>
                  </div>
                  <Chip tone={r.tier === "alert" ? "rust" : "amber"}>{r.tier}</Chip>
                </li>
              ))}
              {plume.recipients.length === 0 && <li className="text-[12px] text-ink-soft">No neighbours inside the plume.</li>}
            </ul>
          </Panel>

          <Panel title="Farmer advisory messages" subtitle="Hindi & Dogri voice scripts" dense>
            <p className="text-[13px] leading-relaxed text-ink">{plume.alert.messageHi}</p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">{plume.alert.messageDo}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Chip tone="neutral">Inspect within 72 h</Chip>
              <Chip tone="green">Wind geometry</Chip>
            </div>
          </Panel>

          <Panel title="Geometry delta summary" dense>
            <ul className="space-y-1.5 text-[12px] leading-snug text-ink-soft">
              <li>
                <span className="font-semibold text-green-800">Downwind only:</span>{" "}
                {missed.length ? missed.map(nameOf).join(", ") : "None"}
              </li>
              <li>
                <span className="font-semibold text-rust">Circle only (upwind):</span>{" "}
                {falsePositives.length ? falsePositives.map(nameOf).join(", ") : "None"}
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
