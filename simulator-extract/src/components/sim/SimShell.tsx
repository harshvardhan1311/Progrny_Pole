"use client";

/**
 * /sim — CAD-faithful interactive hardware & farmland twin.
 * All telemetry, valve schedules, and deterrence commands flow through the same
 * gateway endpoints that power /farmer, /, and /demo.
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { cx } from "@/components/ui";
import { fmtNum } from "@/lib/format";
import type { Crop } from "@/lib/types";
import { CAD_HOTSPOTS, type FaultKind, type SimView } from "./simModel";
import { useTwin } from "./useTwin";

const FieldScene = dynamic(() => import("./FieldScene"), {
  ssr: false,
  loading: () => <div className="sim-loading">Loading CAD pole model & farmland twin…</div>,
});

const VIEWS: { id: SimView; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "cutaway", label: "Cutaway" },
  { id: "pole", label: "Pole" },
  { id: "optics", label: "Optics" },
  { id: "soil", label: "Soil" },
  { id: "valve", label: "Valve" },
  { id: "solar", label: "Solar" },
];

const FAULTS: { value: FaultKind; label: string }[] = [
  { value: "none", label: "No fault (nominal)" },
  { value: "low-battery", label: "Low battery (3.18 V)" },
  { value: "sensor-fail", label: "Sensor fail (45 cm N/A)" },
  { value: "packet-loss", label: "Packet loss (50% drop)" },
  { value: "gateway-offline", label: "Gateway offline" },
];

const BTN =
  "sim-focus inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium leading-4 disabled:cursor-not-allowed disabled:opacity-40";
const PRIMARY = "border-[#e9a23b] bg-[#e9a23b] text-[#1b2a22] hover:bg-[#f0b45a]";
const DANGER = "border-[#b5452f] bg-[#b5452f] text-[#f6f1e7] hover:bg-[#c8543b]";
const GHOST = "border-white/25 bg-[#0b1f19]/80 text-[#f6f1e7] backdrop-blur-sm hover:bg-[#16362c]";
const ARMED = "border-[#52b788] bg-[#143d2e]/90 text-[#b7e4c7] backdrop-blur-sm";
const ACTIVE_TAB = "border-[#f6f1e7] bg-[#f6f1e7] !text-[#14342b] font-semibold";

export function SimShell() {
  const twin = useTwin();
  const [leftTab, setLeftTab] = useState<"controls" | "sandbox">("controls");
  const [mobilePane, setMobilePane] = useState<"control" | "status">("control");

  const valveOpen = Boolean(twin.valve?.open);
  const outputs = twin.guard?.state ?? null;
  const pattern = outputs?.pattern ?? null;
  const lastEvent = twin.guard?.events?.[0] ?? null;

  const latestWeather = twin.snapshot?.weather.daily[twin.snapshot.weather.daily.length - 1] ?? null;
  const activeAlert =
    twin.snapshot?.alerts.find(
      (a) => a.plotId === twin.plot?.id || a.affectedPlotIds.includes(twin.plot?.id ?? ""),
    ) ?? null;

  const activeHotspot =
    CAD_HOTSPOTS.find((h) => h.id === twin.selectedHotspot) ?? null;

  const t15 = twin.telemetry.soil15Pct;
  const t45 = twin.telemetry.soil45Pct;
  const thresholdPct =
    twin.tawMm > 0 && twin.thresholdMm !== null
      ? Math.round((twin.thresholdMm / twin.tawMm) * 100)
      : 50;

  return (
    <div className="sim-root">
      <div className="sim-stage">
        <FieldScene
          view={twin.view}
          cutaway={twin.cutaway}
          xray={twin.xray}
          valveOpen={valveOpen}
          active={twin.active}
          armed={twin.armed}
          pattern={pattern}
          animal={twin.animal}
          growthStage={twin.plot?.growthStage ?? "development"}
          telemetry={twin.telemetry}
          fault={twin.fault}
          env={twin.env}
          gatewayWindKmh={latestWeather ? Math.round(latestWeather.windMs * 3.6 * 10) / 10 : undefined}
          gatewayWindDirDeg={latestWeather?.windDirDeg}
          gatewayRaining={latestWeather ? latestWeather.rainMm > 0.2 : undefined}
          alert={activeAlert}
          readingSeq={twin.readingSeq}
          scanPulseAt={twin.scanPulseAt}
          audioEnabled={twin.audioEnabled}
          inspectHotspots={twin.inspectHotspots}
          selectedHotspot={twin.selectedHotspot}
          onSelectHotspot={(id) => twin.setSelectedHotspot(id)}
          onAnimalEnteredPir={twin.animalEnteredPir}
          onAnimalArrived={twin.animalArrived}
          onAnimalGone={twin.animalGone}
        />
      </div>

      <div className="sim-hud">
        {/* Top bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
          <div className="sim-panel pointer-events-auto min-w-0 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display text-[19px] leading-5 tracking-[-0.02em] text-[#f6f1e7]">
                BHUMESH
                <span className="ml-2 align-middle font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9f9889]">
                  3D Hardware Twin
                </span>
              </p>
              {twin.telemetry.hasPreviewOverride && (
                <span className="rounded-full border border-[#e9a23b]/60 bg-[#e9a23b]/20 px-2 py-0.5 text-[10px] font-semibold tracking-[0.08em] text-[#ffd487]">
                  PREVIEW OVERRIDE
                </span>
              )}
              {twin.fault !== "none" && (
                <span className="rounded-full border border-[#b5452f]/70 bg-[#b5452f]/30 px-2 py-0.5 text-[10px] font-semibold tracking-[0.06em] text-[#ffd5cd]">
                  FAULT: {twin.fault}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#b8b2a2]">
              <span>
                Pole {twin.pole?.id.replace(/[^0-9]/g, "") ?? "—"} · node {twin.nodeId ?? "—"} ·{" "}
                {twin.telemetry.crop}
              </span>
              {twin.snapshot && twin.snapshot.plots.length > 1 && (
                <label className="inline-flex items-center gap-1">
                  <span className="sr-only">Field</span>
                  <select
                    value={twin.plotId ?? ""}
                    onChange={(e) => twin.selectPlot(e.target.value)}
                    className="sim-focus rounded-[7px] border border-white/20 bg-[#0b1f19] px-1.5 py-0.5 text-[11px] text-[#f6f1e7]"
                  >
                    {twin.snapshot.plots.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#0b1f19]">
                        {p.name.split(" · ")[0]} · {p.crop} ({p.variety})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={twin.cutaway}
              onClick={() => twin.setCutaway(!twin.cutaway)}
              className={cx(BTN, "min-h-8 px-2.5 text-[11px]", twin.cutaway ? ARMED : GHOST)}
            >
              Cutaway
            </button>
            <button
              type="button"
              aria-pressed={twin.xray}
              onClick={() => twin.setXray(!twin.xray)}
              className={cx(BTN, "min-h-8 px-2.5 text-[11px]", twin.xray ? ARMED : GHOST)}
            >
              X-ray
            </button>
            <button
              type="button"
              aria-pressed={twin.inspectHotspots}
              onClick={() => {
                const next = !twin.inspectHotspots;
                twin.setInspectHotspots(next);
                if (!next) twin.setSelectedHotspot(null);
              }}
              className={cx(BTN, "min-h-8 px-2.5 text-[11px]", twin.inspectHotspots ? ARMED : GHOST)}
            >
              Inspect parts
            </button>
            <button
              type="button"
              aria-pressed={twin.audioEnabled}
              onClick={() => twin.setAudioEnabled(!twin.audioEnabled)}
              className={cx(BTN, "min-h-8 px-2.5 text-[11px]", twin.audioEnabled ? ARMED : GHOST)}
            >
              {twin.audioEnabled ? "Siren audio: On" : "Siren audio: Muted"}
            </button>

            <span
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full border bg-[#0b1f19]/75 px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm",
                twin.connected
                  ? "border-[#52b788]/40 text-[#b7e4c7]"
                  : "border-[#b5452f]/50 text-[#f2c9bf]",
              )}
            >
              <span
                className={cx("h-1.5 w-1.5 rounded-full", twin.connected ? "bg-[#52b788]" : "bg-[#b5452f]")}
                aria-hidden
              />
              {twin.connected ? "Gateway connected" : "Gateway offline"}
            </span>
            <Link href="/" className={cx(BTN, GHOST, "min-h-8 px-2 text-[11px]")}>
              Dashboard
            </Link>
            <Link href="/demo" className={cx(BTN, GHOST, "min-h-8 px-2 text-[11px]")}>
              Presenter
            </Link>
            <Link href="/farmer" className={cx(BTN, GHOST, "min-h-8 px-2 text-[11px]")}>
              Farmer app
            </Link>
          </div>
        </header>

        {/* Bottom HUD */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex max-h-[58dvh] flex-col gap-2 overflow-y-auto p-3 sm:max-h-none sm:flex-row sm:items-end sm:justify-between sm:p-4">
          {/* Left Panel: Views + Actuators / Sandbox */}
          <div className="flex flex-col gap-2 sm:w-[400px] sm:shrink-0">
            <div className="flex gap-1 sm:hidden" role="group" aria-label="Mobile panel switch">
              <button
                type="button"
                aria-pressed={mobilePane === "control"}
                onClick={() => setMobilePane("control")}
                className={cx(BTN, "flex-1", mobilePane === "control" ? ACTIVE_TAB : GHOST)}
              >
                Controls
              </button>
              <button
                type="button"
                aria-pressed={mobilePane === "status"}
                onClick={() => setMobilePane("status")}
                className={cx(BTN, "flex-1", mobilePane === "status" ? ACTIVE_TAB : GHOST)}
              >
                Telemetry
              </button>
            </div>

            <section
              className={cx("sim-panel p-3", mobilePane === "status" ? "hidden sm:block" : "block")}
              aria-label="Twin controls"
            >
              {/* Camera views */}
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Camera view">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={twin.view === v.id}
                    onClick={() => twin.setView(v.id)}
                    className={cx(
                      BTN,
                      "min-h-7 px-2 text-[11px]",
                      twin.view === v.id ? ACTIVE_TAB : GHOST,
                    )}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              {/* Left tabs */}
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-[9px] bg-white/5 p-0.5">
                <button
                  type="button"
                  aria-pressed={leftTab === "controls"}
                  onClick={() => setLeftTab("controls")}
                  className={cx(
                    "sim-focus rounded-[7px] py-1 text-[11px] font-semibold transition-colors",
                    leftTab === "controls" ? "bg-[#f6f1e7] text-[#14342b]" : "text-[#c8c2b2] hover:text-white",
                  )}
                >
                  Actuators & Field
                </button>
                <button
                  type="button"
                  aria-pressed={leftTab === "sandbox"}
                  onClick={() => setLeftTab("sandbox")}
                  className={cx(
                    "sim-focus rounded-[7px] py-1 text-[11px] font-semibold transition-colors",
                    leftTab === "sandbox" ? "bg-[#f6f1e7] text-[#14342b]" : "text-[#c8c2b2] hover:text-white",
                  )}
                >
                  Sandbox & Faults
                </button>
              </div>

              {leftTab === "controls" ? (
                <>
                  {/* Deterrence */}
                  <div className="mt-2 border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b8b2a2]">
                        PIR Guard & Beacon
                      </h2>
                      <span className="text-[10px] text-[#9f9889]">animal: {twin.animal}</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={twin.armed}
                        onClick={() => twin.arm(!twin.armed)}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        className={cx(BTN, twin.armed ? ARMED : GHOST)}
                      >
                        {twin.armed ? "Armed" : "Arm auto"}
                      </button>
                      <button
                        type="button"
                        onClick={twin.triggerAnimal}
                        disabled={twin.busy !== null || twin.animal === "approach" || twin.nodeId === null}
                        className={cx(BTN, GHOST)}
                      >
                        Trigger animal
                      </button>
                      <button
                        type="button"
                        onClick={twin.fireManual}
                        disabled={twin.busy !== null || twin.active || twin.nodeId === null}
                        className={cx(BTN, GHOST)}
                      >
                        Siren + strobe
                      </button>
                      <button
                        type="button"
                        onClick={twin.stopOutputs}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        className={cx(BTN, DANGER)}
                      >
                        Stop outputs
                      </button>
                    </div>
                    {twin.animal === "linger" && (
                      <button
                        type="button"
                        onClick={twin.clearAnimal}
                        className={cx(BTN, GHOST, "mt-1.5 w-full min-h-8 text-[11px]")}
                      >
                        Clear lingering animal
                      </button>
                    )}
                  </div>

                  {/* Irrigation */}
                  <div className="mt-2 border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b8b2a2]">
                        Solenoid Valve & Drip Rig
                      </h2>
                      <span className="text-[10px] text-[#9f9889]">
                        {twin.decision?.shouldIrrigate
                          ? `Need ${fmtNum(twin.decision.netLitres, 0)} L`
                          : "Threshold satisfied"}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={twin.startWater}
                        disabled={
                          twin.busy !== null ||
                          twin.nodeId === null ||
                          valveOpen ||
                          !twin.decision ||
                          !twin.decision.shouldIrrigate
                        }
                        className={cx(BTN, PRIMARY)}
                      >
                        Start irrigation
                      </button>
                      <button
                        type="button"
                        onClick={twin.stopWater}
                        disabled={twin.busy !== null || twin.nodeId === null || !valveOpen}
                        className={cx(BTN, DANGER)}
                      >
                        Stop irrigation
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={twin.testValve}
                        disabled={twin.busy !== null || twin.nodeId === null || valveOpen}
                        className={cx(BTN, GHOST, "text-[11px]")}
                      >
                        Bench-test valve (2 min)
                      </button>
                      <button
                        type="button"
                        onClick={twin.scanLeaf}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        className={cx(BTN, GHOST, "text-[11px]")}
                      >
                        Capture leaf scan
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                /* Sandbox tab */
                <div className="mt-2 space-y-2 border-t border-white/10 pt-2 text-[11px]">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#b8b2a2]">
                        Gateway Soil & Fault Sim
                      </span>
                      <button
                        type="button"
                        onClick={twin.resetDemo}
                        disabled={twin.busy !== null}
                        className="text-[10px] font-medium text-[#e9a23b] hover:underline disabled:opacity-40"
                      >
                        Reset demo
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={twin.pourWater}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        className={cx(BTN, GHOST)}
                      >
                        Pour +20 L
                      </button>
                      <button
                        type="button"
                        onClick={twin.drySoil}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        className={cx(BTN, GHOST)}
                      >
                        Dry -soil
                      </button>
                    </div>
                    <label className="mt-1.5 block">
                      <span className="text-[10px] text-[#9f9889]">Hardware fault injection (30 s)</span>
                      <select
                        value={twin.fault}
                        disabled={twin.busy !== null || twin.nodeId === null}
                        onChange={(e) => twin.injectFault(e.target.value as FaultKind)}
                        className="sim-focus mt-0.5 w-full rounded-[8px] border border-white/20 bg-[#0b1f19] px-2 py-1.5 text-[12px] text-[#f6f1e7]"
                      >
                        {FAULTS.map((f) => (
                          <option key={f.value} value={f.value} className="bg-[#0b1f19]">
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#b8b2a2]">
                        Environment Preview
                      </span>
                      {twin.telemetry.hasPreviewOverride && (
                        <button
                          type="button"
                          onClick={twin.clearEnvOverride}
                          className="text-[10px] font-medium text-[#52b788] hover:underline"
                        >
                          Sync to gateway
                        </button>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-1.5">
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-[#c8c2b2]">Solar Hour: {fmtNum(twin.env.solarHour, 0)}h</span>
                        <input
                          type="range"
                          min={0}
                          max={23}
                          step={1}
                          value={twin.env.solarHour}
                          onChange={(e) =>
                            twin.setEnv({ overrideEnv: true, solarHour: Number(e.target.value) })
                          }
                          className="w-36 accent-[#e9a23b]"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-[#c8c2b2]">Wind: {twin.env.windSpeedKmh} km/h</span>
                        <input
                          type="range"
                          min={0}
                          max={32}
                          step={1}
                          value={twin.env.windSpeedKmh}
                          onChange={(e) =>
                            twin.setEnv({ overrideEnv: true, windSpeedKmh: Number(e.target.value) })
                          }
                          className="w-36 accent-[#e9a23b]"
                        />
                      </label>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <select
                          aria-label="Crop visual preview"
                          value={twin.env.cropOverride ?? ""}
                          onChange={(e) =>
                            twin.setEnv({
                              cropOverride: (e.target.value || null) as Crop | null,
                            })
                          }
                          className="sim-focus rounded-[7px] border border-white/20 bg-[#0b1f19] px-2 py-1 text-[11px] text-[#f6f1e7]"
                        >
                          <option value="">Plot crop ({twin.plot?.crop ?? "—"})</option>
                          <option value="wheat">Preview: Wheat</option>
                          <option value="mustard">Preview: Mustard</option>
                          <option value="paddy">Preview: Paddy</option>
                        </select>
                        <button
                          type="button"
                          aria-pressed={twin.env.raining}
                          onClick={() =>
                            twin.setEnv({ overrideEnv: true, raining: !twin.env.raining })
                          }
                          className={cx(BTN, "min-h-7 px-2 text-[11px]", twin.env.raining ? ARMED : GHOST)}
                        >
                          {twin.env.raining ? "Rain: On" : "Rain: Off"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {twin.message && (
                <p
                  role="status"
                  className={cx(
                    "mt-2 rounded-[8px] border px-2.5 py-1.5 text-[11px] leading-4",
                    twin.message.tone === "positive"
                      ? "border-[#52b788]/40 bg-[#52b788]/12 text-[#b7e4c7]"
                      : twin.message.tone === "attention"
                        ? "border-[#e9a23b]/40 bg-[#e9a23b]/12 text-[#f3c97a]"
                        : "border-[#b5452f]/50 bg-[#b5452f]/18 text-[#f2c9bf]",
                  )}
                >
                  {twin.message.text}
                </p>
              )}
            </section>
          </div>

          {/* Right Panel: Telemetry + Hardware Spec Card */}
          <section
            className={cx("sim-panel p-3 sm:w-[305px] sm:shrink-0", mobilePane === "control" ? "hidden sm:block" : "block")}
            aria-label="Twin telemetry"
          >
            {activeHotspot ? (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e9a23b]">
                      CAD Subsystem
                    </p>
                    <h2 className="text-[14px] font-semibold text-[#f6f1e7]">{activeHotspot.title}</h2>
                    <p className="text-[11px] text-[#9f9889]">{activeHotspot.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => twin.setSelectedHotspot(null)}
                    className={cx(BTN, GHOST, "min-h-7 px-2 text-[11px]")}
                  >
                    Close
                  </button>
                </div>
                <p className="text-[12px] leading-4 text-[#d8d2c2]">{activeHotspot.summary}</p>
                <p className="rounded-[8px] border border-white/10 bg-white/5 px-2 py-1.5 text-[11px] text-[#b7e4c7]">
                  {activeHotspot.spec}
                </p>
                <button
                  type="button"
                  onClick={() => twin.setView(activeHotspot.cameraView)}
                  className={cx(BTN, PRIMARY, "w-full min-h-8 text-[11px]")}
                >
                  Focus camera on module
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.14em] text-[#9f9889]">Root-zone water</p>
                    <p className="tabular mt-0.5 text-[24px] font-semibold leading-none text-[#f6f1e7]">
                      {fmtNum(twin.storedMm, 1)}
                      <span className="ml-1 text-[12px] font-normal text-[#b8b2a2]">mm</span>
                    </p>
                  </div>
                  <p className="text-right text-[10px] leading-4 text-[#9f9889]">
                    action threshold
                    <br />
                    <span className="tabular text-[12px] text-[#d8d2c2]">
                      {twin.thresholdMm === null ? "—" : `${fmtNum(twin.thresholdMm, 1)} mm (${thresholdPct}%)`}
                    </span>
                  </p>
                </div>

                {/* Dual probe moisture bars */}
                <div className="mt-2 space-y-1.5">
                  <div>
                    <div className="flex justify-between text-[10px] text-[#b8b2a2]">
                      <span>Probe 15 cm</span>
                      <span className="tabular">{t15 !== null ? `${fmtNum(t15, 1)}%` : "—"}</span>
                    </div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#46b5d1]"
                        style={{ width: `${Math.max(0, Math.min(100, t15 ?? 0))}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-[#b8b2a2]">
                      <span>Probe 45 cm</span>
                      <span className={cx("tabular", twin.telemetry.sensor45Failed && "text-[#f29f8d]")}>
                        {twin.telemetry.sensor45Failed
                          ? "FAULT (N/A)"
                          : t45 !== null
                            ? `${fmtNum(t45, 1)}%`
                            : "—"}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={cx(
                          "h-full rounded-full",
                          twin.telemetry.sensor45Failed ? "bg-[#b5452f]" : "bg-[#52b788]",
                        )}
                        style={{
                          width: `${twin.telemetry.sensor45Failed ? 100 : Math.max(0, Math.min(100, t45 ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <dl className="mt-2.5 space-y-1 border-t border-white/10 pt-2 text-[11px] leading-4">
                  <Row
                    label="Valve & flow"
                    value={
                      valveOpen
                        ? `Open · ${fmtNum(twin.telemetry.flowLpm, 0)} L/m (${fmtNum(twin.telemetry.deliveredLitres, 1)} L)`
                        : "Closed"
                    }
                    tone={valveOpen ? "amber" : "muted"}
                  />
                  <Row
                    label="Deterrence"
                    value={
                      twin.active
                        ? `${[outputs?.siren ? "siren" : null, outputs?.strobe ? "strobe" : null].filter(Boolean).join("+")} · ${twin.remaining}s`
                        : twin.armed
                          ? "Auto armed"
                          : "Idle"
                    }
                    tone={twin.active || twin.armed ? "amber" : "muted"}
                  />
                  <Row label="Pattern" value={pattern ?? "—"} />
                  <Row
                    label="Solar · Battery"
                    value={`${fmtNum(twin.telemetry.solarWatts, 1)} W · ${
                      twin.telemetry.batterySocPct !== null ? `${fmtNum(twin.telemetry.batterySocPct, 0)}%` : "—"
                    } (${twin.telemetry.batteryV !== null ? `${fmtNum(twin.telemetry.batteryV, 2)} V` : "—"})`}
                    tone={twin.telemetry.lowBattery ? "danger" : "default"}
                  />
                  <Row
                    label="LoRa IN865"
                    value={`SF${twin.telemetry.sf} · ${
                      twin.telemetry.rssiDbm !== null ? `${fmtNum(twin.telemetry.rssiDbm, 0)} dBm` : "—"
                    } · #${twin.readingSeq}`}
                  />
                  <Row
                    label="Air · Lux"
                    value={`${twin.telemetry.airTempC !== null ? `${fmtNum(twin.telemetry.airTempC, 1)}°C` : "—"} · ${fmtNum(twin.telemetry.lux, 0)} lx`}
                  />
                  <Row
                    label="Deterrence cost"
                    value={twin.guard ? `${fmtNum(twin.guard.batteryCostPct, 1)}% bank · ${lastEvent?.trigger ?? "none"}` : "—"}
                  />
                </dl>

                <p className="mt-2 border-t border-white/10 pt-1.5 text-[10px] leading-3.5 text-[#9f9889]">
                  Node telemetry flags: {twin.pole?.sensors.join(", ") ?? "—"}
                  {twin.pole && !twin.pole.camera ? " · camera passive on wire" : ""}. Click{" "}
                  <strong className="text-[#d8d2c2]">Inspect parts</strong> for 3D CAD modules.
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "muted" | "amber" | "danger";
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="shrink-0 text-[#9f9889]">{label}</dt>
      <dd
        className={cx(
          "tabular min-w-0 truncate text-right font-medium",
          tone === "danger"
            ? "text-[#ff8a75]"
            : tone === "amber"
              ? "text-[#f3c97a]"
              : tone === "muted"
                ? "text-[#d8d2c2]"
                : "text-[#f6f1e7]",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
