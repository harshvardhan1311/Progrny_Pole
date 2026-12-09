"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Box,
  Cpu,
  Droplets,
  FileSpreadsheet,
  Landmark,
  Leaf,
  Map as MapIcon,
  Radio,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  Store,
  Wind,
} from "lucide-react";
import { useField } from "@/lib/useField";
import { Badge, Button, cx } from "@/components/ui";
import { fmtTime, relative } from "@/lib/format";
import type { MapMode } from "@/components/FieldMap";
import { DEMO_MAP_HASH } from "@/lib/demo-map";
import { Overview } from "@/components/views/Overview";
import { PoleView } from "@/components/views/PoleView";
import { WaterView } from "@/components/views/WaterView";
import { SprayView } from "@/components/views/SprayView";
import { AlertsView } from "@/components/views/AlertsView";
import { PacketsView } from "@/components/views/PacketsView";
import { IdentityView } from "@/components/views/IdentityView";
import { DiagnosisView } from "@/components/views/DiagnosisView";
import { GuardDashboardView } from "@/components/views/GuardDashboardView";
import { SchemesDashboardView } from "@/components/views/SchemesDashboardView";
import { MarketDashboardView } from "@/components/views/MarketDashboardView";
import {
  DASHBOARD_VIEWS,
  formatNodeInventorySummary,
  readDashboardHash,
  syncPlotAndPole,
  type DashboardViewId,
} from "@/components/views/dashboardModel";

const VIEW_ICONS: Record<DashboardViewId, typeof Activity> = {
  overview: MapIcon,
  water: Droplets,
  spray: Wind,
  guard: ShieldAlert,
  diagnosis: ScanLine,
  poles: Cpu,
  alerts: Activity,
  packets: Radio,
  identity: FileSpreadsheet,
  schemes: Landmark,
  market: Store,
};

export function Console() {
  const { snapshot, connected, error, lastEvent, refresh } = useField();
  const [view, setView] = useState<DashboardViewId>("overview");
  const [demoMap, setDemoMap] = useState(false);
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [poleId, setPoleId] = useState<string>("pole-1");
  const [mapMode, setMapMode] = useState<MapMode>("both");
  const [now, setNow] = useState(() => Date.now());
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const syncFromHash = () => {
      const resolved = readDashboardHash(window.location.hash);
      setView(resolved.view);
      setDemoMap(resolved.demoMap);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    const synced = syncPlotAndPole(snapshot.plots, snapshot.poles, selectedPlotId);
    if (synced.plotId && synced.plotId !== selectedPlotId) {
      setSelectedPlotId(synced.plotId);
      setPoleId(synced.poleId);
    }
  }, [snapshot, selectedPlotId]);

  const handleSelectPlot = (nextPlotId: string) => {
    if (!snapshot) {
      setSelectedPlotId(nextPlotId);
      return;
    }
    const synced = syncPlotAndPole(snapshot.plots, snapshot.poles, nextPlotId);
    setSelectedPlotId(synced.plotId);
    setPoleId(synced.poleId);
  };

  const handleSelectPole = (nextPoleId: string) => {
    setPoleId(nextPoleId);
    const pole = snapshot?.poles.find((p) => p.id === nextPoleId);
    if (pole) setSelectedPlotId(pole.plotId);
  };

  const go = (id: DashboardViewId) => {
    setDemoMap(false);
    setView(id);
    window.history.replaceState(null, "", `#${id}`);
  };

  const frameAgo = snapshot?.stats.lastFrameAt ? relative(snapshot.stats.lastFrameAt, now) : "never";
  const stale = snapshot?.stats.lastFrameAt ? now - snapshot.stats.lastFrameAt > 45_000 : true;
  const activeAlert = useMemo(() => snapshot?.alerts[0] ?? null, [snapshot]);

  const [resetError, setResetError] = useState<string | null>(null);

  const onReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      const res = await fetch("/api/reset", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      refresh();
    } catch (e) {
      setResetError(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setResetting(false);
    }
  };

  if (!snapshot) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-8">
        <div className="panel max-w-md p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-green-800 text-white">
            <Leaf size={20} />
          </div>
          <h1 className="font-display text-xl font-bold text-ink">Bhumesh</h1>
          <p className="mt-1.5 text-[13px] text-ink-soft">
            {error ? `Gateway unreachable: ${error}` : "Connecting to gateway stream…"}
          </p>
          <div className="mt-4 flex justify-center">
            <Button tone="primary" onClick={refresh}>
              Retry connection
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh">
      <header className="no-print sticky top-0 z-30 border-b border-[#dce4df] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-2.5">
          {/* Brand + Live Stream Dot */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-800 text-white shadow-xs">
              <Leaf size={17} />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-[17px] font-bold leading-none text-ink">Bhumesh</span>
                <span className="hidden text-[12px] text-ink-soft sm:inline">Jammu</span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-soft">
                <span className="inline-flex items-center gap-1">
                  <span
                    className={cx(
                      "h-2 w-2 rounded-full",
                      connected ? (stale ? "bg-amber" : "bg-green-600 live-dot") : "bg-rust",
                    )}
                    aria-hidden
                  />
                  {connected ? (stale ? "Stale" : "Live") : "Offline"}
                </span>
                <span className="hidden sm:inline">· Frame {frameAgo}</span>
              </div>
            </div>
          </div>

          {/* Truthful compact node inventory badge */}
          <Badge kind="neutral" className="inline-flex">
            {formatNodeInventorySummary(snapshot.poles)}
          </Badge>

          {activeAlert && (
            <Badge kind="danger" className="hidden xl:inline-flex">
              {activeAlert.diseaseLabel} ({activeAlert.affectedPlotIds.length} in plume)
            </Badge>
          )}

          {/* Global Plot Switcher + Cross-Route Links */}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div className="hidden items-center gap-1 rounded-lg border border-[#dce4df] bg-paper p-0.5 sm:flex" role="group" aria-label="Plot switcher">
              {snapshot.plots.map((p) => {
                const active = p.id === selectedPlotId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPlot(p.id)}
                    className={cx(
                      "rounded-md px-2.5 py-1 text-[11.5px] font-medium transition",
                      active ? "bg-green-800 text-white shadow-xs" : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {p.name.split(" · ")[0]}
                  </button>
                );
              })}
            </div>

            <span className="tabular hidden px-1 font-mono text-[11.5px] text-ink-soft md:inline">
              {fmtTime(now)}
            </span>

            <Link
              href="/sim"
              className="inline-flex items-center gap-1.5 rounded-lg border border-green-800 bg-green-800 px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-green-700"
            >
              <Box size={14} />
              <span>Field twin</span>
            </Link>
            <Link
              href="/farmer"
              className="rounded-lg border border-[#ced9d2] bg-white px-2.5 py-1.5 text-[12px] font-medium text-ink transition hover:bg-paper-2"
            >
              Farmer app
            </Link>
            <Link
              href="/demo"
              className="hidden rounded-lg border border-[#ced9d2] bg-white px-2.5 py-1.5 text-[12px] font-medium text-ink transition hover:bg-paper-2 lg:inline-block"
            >
              Presenter
            </Link>
            <Link
              href="/expert"
              className="hidden rounded-lg border border-[#ced9d2] bg-white px-2.5 py-1.5 text-[12px] font-medium text-ink transition hover:bg-paper-2 lg:inline-block"
            >
              Expert
            </Link>
            <Button size="sm" tone="ghost" onClick={onReset} disabled={resetting} title="Reset demo database">
              <RotateCcw size={13} />
              <span>{resetting ? "Resetting…" : "Reset"}</span>
            </Button>
          </div>
        </div>
        {lastEvent && (
          <div className="border-t border-[#edf2ef] bg-paper/60 px-4 py-1 text-[11px] text-ink-soft">
            <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
              <span>
                Latest bus event: <span className="font-medium text-ink">{lastEvent.type}</span> · {relative(lastEvent.ts, now)}
              </span>
            </div>
          </div>
        )}
      </header>

      <div className="mx-auto flex max-w-[1600px] gap-4 px-3 py-4 lg:px-5">
        <nav className="no-print sticky top-[74px] hidden h-fit w-[204px] shrink-0 flex-col gap-1 md:flex" aria-label="Dashboard sections">
          {DASHBOARD_VIEWS.map((item) => {
            const active = item.id === view;
            const Icon = VIEW_ICONS[item.id];
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.ariaLabel}
                onClick={() => go(item.id)}
                className={cx(
                  "group flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition",
                  active
                    ? "border-green-800 bg-green-800 text-white shadow-xs"
                    : "border-transparent bg-transparent text-ink-soft hover:border-[#dce4df] hover:bg-white hover:text-ink",
                )}
              >
                <Icon size={16} className={active ? "text-green-100" : "text-ink-faint group-hover:text-green-800"} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-1">
                    <span className="truncate text-[13px] font-semibold">{item.label}</span>
                    <span className={cx("text-[11px]", active ? "text-green-100/80" : "text-ink-faint")}>{item.hi}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <main className="min-w-0 flex-1">
          {/* Mobile horizontal nav */}
          <div className="no-print mb-3 flex gap-1.5 overflow-x-auto pb-1 md:hidden">
            {DASHBOARD_VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.ariaLabel}
                onClick={() => go(item.id)}
                className={cx(
                  "shrink-0 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium",
                  item.id === view ? "border-green-800 bg-green-800 text-white" : "border-[#dce4df] bg-white text-ink-soft",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {(error || resetError) && (
            <div className="mb-3 rounded-lg border border-rust/30 bg-rust-soft px-3.5 py-2 text-[12.5px] font-medium text-rust">
              Gateway warning: {error ?? resetError}
            </div>
          )}

          {view === "overview" && (
            <Overview
              snapshot={snapshot}
              mode={mapMode}
              setMode={setMapMode}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
              onRefresh={refresh}
              onNavigate={go}
            />
          )}
          {view === "poles" && (
            <PoleView
              snapshot={snapshot}
              poleId={poleId}
              onPoleChange={handleSelectPole}
              onRefresh={refresh}
            />
          )}
          {view === "water" && (
            <WaterView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
              onRefresh={refresh}
              onNavigate={go}
            />
          )}
          {view === "spray" && <SprayView snapshot={snapshot} />}
          {view === "alerts" && (
            <AlertsView
              key={demoMap ? DEMO_MAP_HASH : "operational"}
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
              syntheticScenario={demoMap}
            />
          )}
          {view === "packets" && <PacketsView snapshot={snapshot} onRefresh={refresh} />}
          {view === "identity" && (
            <IdentityView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
            />
          )}
          {view === "diagnosis" && (
            <DiagnosisView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
              onRefresh={refresh}
            />
          )}
          {view === "guard" && (
            <GuardDashboardView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
              onRefresh={refresh}
            />
          )}
          {view === "schemes" && (
            <SchemesDashboardView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
            />
          )}
          {view === "market" && (
            <MarketDashboardView
              snapshot={snapshot}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handleSelectPlot}
            />
          )}
        </main>
      </div>
    </div>
  );
}
