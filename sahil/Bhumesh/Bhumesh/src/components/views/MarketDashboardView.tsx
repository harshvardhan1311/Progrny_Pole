"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, Tooltip, XAxis, YAxis } from "recharts";
import { ExternalLink, IndianRupee, Sprout, TrendingUp } from "lucide-react";
import type { FieldSnapshot } from "@/lib/types";
import { referenceEt0 } from "@/lib/agronomy";
import { Badge, Button, Chip, Empty, KeyValue, Panel, Stat, cx } from "@/components/ui";
import { fmtNum } from "@/lib/format";
import {
  FieldLane,
  currentMspRows,
  failureText,
  inr,
  moneyOrNotRecorded,
  mspRowsForCrop,
  readJson,
  snapshotIsStale,
  validMarketGet,
  type MarketGet,
  type RequestFailure,
} from "@/components/farmer/services";
import { cropName, fmtDateLong } from "@/components/farmer/model";
import { ChartBox } from "./ChartBox";
import { buildSeasonChartSeries } from "./dashboardModel";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
  initialData?: MarketGet;
}

export function MarketDashboardView({
  snapshot,
  selectedPlotId,
  onSelectPlot,
  initialData,
}: Props) {
  const activePlot =
    snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0] ?? null;
  const plotId = activePlot?.id ?? "plot-a";

  const [data, setData] = useState<MarketGet | null>(initialData ?? null);
  const [failure, setFailure] = useState<RequestFailure | null>(null);
  const [showAllMsp, setShowAllMsp] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const readsRef = useRef(new FieldLane());

  useEffect(() => {
    if (initialData) return;
    const token = readsRef.current.begin(plotId);
    setData(null);
    setFailure(null);
    void (async () => {
      const result = await readJson<unknown>(
        `/api/market?plotId=${encodeURIComponent(plotId)}`,
        {},
        token.signal,
      );
      if (!readsRef.current.current(token, plotId)) return;
      if (!result.ok) {
        if (result.failure !== "aborted") setFailure(result.failure);
        return;
      }
      if (!validMarketGet(result.data)) {
        setFailure("invalid-json");
        return;
      }
      setData(result.data);
    })();
    return () => readsRef.current.cancel();
  }, [plotId, reloadKey, initialData]);

  const cropMspRows = useMemo(
    () => (data && activePlot ? mspRowsForCrop(data.msp, activePlot.crop) : []),
    [data, activePlot],
  );
  const displayedMspRows = showAllMsp && data ? data.msp : cropMspRows;
  const currentCropMsp = useMemo(() => currentMspRows(cropMspRows)[0] ?? null, [cropMspRows]);

  const mspChartData = useMemo(
    () =>
      displayedMspRows.map((row) => ({
        label: `${row.cropLabel} (${row.cropYear})`,
        msp: row.mspPerQuintalInr,
      })),
    [displayedMspRows],
  );

  const weatherData = useMemo(
    () =>
      snapshot.weather.daily.slice(0, 7).map((d) => ({
        day: d.date.slice(5),
        et0: Number((d.et0Mm ?? referenceEt0(d).et0Mm).toFixed(2)),
        rain: Number(d.rainMm.toFixed(1)),
      })),
    [snapshot.weather.daily],
  );

  const plotSeasons = useMemo(
    () => snapshot.seasons.filter((s) => s.plotId === plotId),
    [snapshot.seasons, plotId],
  );
  const seasonSeries = useMemo(() => buildSeasonChartSeries(plotSeasons), [plotSeasons]);
  const todayIso = new Date(snapshot.now).toISOString().slice(0, 10);
  const stale = data ? snapshotIsStale(data.snapshotDate, todayIso) : false;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4df] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-green-100 text-green-800">
            <IndianRupee size={18} />
          </div>
          <div>
            <h1 className="text-[16px] font-semibold leading-tight text-ink">
              Mandi, MSP & Season Ledger
            </h1>
            <p className="text-[12px] text-ink-soft">
              Gazetted MSP rates paired with synthetic demo season totals
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge kind="emulated">Demo crop year 2025–26</Badge>
          {stale && <Badge kind="warn">Snapshot stale</Badge>}
          {snapshot.plots.length > 0 && (
            <select
              aria-label="Select plot for market ledger"
              value={plotId}
              onChange={(e) => onSelectPlot?.(e.target.value)}
              className="rounded-lg border border-[#ced9d2] bg-paper-2 px-2.5 py-1.5 text-[12px] font-medium text-ink"
            >
              {snapshot.plots.map((plot) => (
                <option key={plot.id} value={plot.id}>
                  {plot.name.split(" · ")[0]} ({plot.crop})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {failure && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rust/30 bg-rust-soft px-3.5 py-2 text-[12.5px] text-rust">
          <span>{failureText("en", failure)}</span>
          <Button size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      {!data ? (
        <Panel title={failure ? "Unable to load market ledger" : "Loading market & season ledger"}>
          <Empty>{failure ? failureText("en", failure) : "Reading MSP snapshot and season records…"}</Empty>
        </Panel>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-4">
              <Stat
                label="Gazetted MSP"
                value={currentCropMsp ? inr("en", currentCropMsp.mspPerQuintalInr, 0) : "—"}
                unit={currentCropMsp ? "/qtl" : undefined}
                hint={currentCropMsp ? `${currentCropMsp.cropLabel} · ${currentCropMsp.cropYear}` : "No row for crop"}
                tone="green"
              />
            </div>
            <div className="panel p-4">
              <Stat
                label="Gross MSP revenue"
                value={moneyOrNotRecorded("en", data.ledger.estimatedRevenueAtMspInr)}
                hint="Yield × Area × MSP (no cost subtracted)"
              />
            </div>
            <div className="panel p-4">
              <Stat
                label="Season water"
                value={fmtNum(data.ledger.waterLitres, 0)}
                unit="L"
                hint={
                  data.ledger.irrigationEvents === 0
                    ? "Empty record, not a measured zero"
                    : `${data.ledger.irrigationEvents} irrigation events`
                }
              />
            </div>
            <div className="panel p-4">
              <Stat
                label="Carbon balance"
                value="Not estimated"
                tone="amber"
                hint="Requires multi-year SOC timeseries"
              />
            </div>
          </div>

          <div className="grid gap-3 xl:grid-cols-[1.15fr_1fr]">
            <Panel
              title="Gazetted MSP comparison"
              subtitle={`Source date ${fmtDateLong("en", data.snapshotDate)}`}
              actions={
                <button
                  type="button"
                  aria-pressed={showAllMsp}
                  onClick={() => setShowAllMsp((v) => !v)}
                  className={cx(
                    "rounded-lg border px-2.5 py-1 text-[11.5px] font-medium",
                    showAllMsp
                      ? "border-green-800 bg-green-800 text-white"
                      : "border-[#ced9d2] bg-paper-2 text-ink",
                  )}
                >
                  {showAllMsp ? "All MSP crops" : `Selected: ${cropName("en", data.ledger.crop)}`}
                </button>
              }
            >
              {mspChartData.length > 0 ? (
                <ChartBox height={210} label="Gazetted MSP comparison chart">
                  <BarChart data={mspChartData} margin={{ top: 8, right: 12, left: -6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dce4df" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <Tooltip />
                    <Bar dataKey="msp" name="INR / quintal" fill="#0b6e4f" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartBox>
              ) : (
                <Empty>No MSP rows available for {cropName("en", data.ledger.crop)}.</Empty>
              )}

              <div className="mt-3 space-y-1.5">
                {displayedMspRows.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e3eae6] bg-paper/60 px-3 py-2 text-[12px]"
                  >
                    <div>
                      <span className="font-semibold text-ink">{row.cropLabel}</span>{" "}
                      <span className="text-ink-soft">
                        · {row.season} {row.cropYear}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular font-semibold text-green-800">
                        {inr("en", row.mspPerQuintalInr, 0)} / qtl
                      </span>
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-ink-faint hover:text-green-800"
                        title={row.source}
                        aria-label={`Open ${row.source} announcement for ${row.cropLabel}`}
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <div className="flex flex-col gap-3">
              <Panel
                title="Season ledger"
                subtitle={`${activePlot?.name.split(" · ")[0] ?? plotId} (${data.ledger.areaHa} ha)`}
                badge={<Chip tone="neutral">{data.ledger.dataOrigin}</Chip>}
              >
                <KeyValue
                  rows={[
                    { k: "Active crop", v: cropName("en", data.ledger.crop) },
                    {
                      k: "Yield recorded",
                      v: data.ledger.yieldTHa !== null ? `${data.ledger.yieldTHa} t/ha` : "Not recorded",
                    },
                    {
                      k: "Gross revenue (at MSP)",
                      v: moneyOrNotRecorded("en", data.ledger.estimatedRevenueAtMspInr),
                    },
                    {
                      k: "Estimated input cost",
                      v: moneyOrNotRecorded("en", data.ledger.estimatedInputCostInr),
                    },
                    { k: "Carbon credits", v: "Not estimated" },
                    {
                      k: "Cumulative rainfall",
                      v:
                        data.ledger.rainfallMm !== null
                          ? `${data.ledger.rainfallMm} mm (${data.ledger.rainfallWindow})`
                          : "Not recorded",
                    },
                  ]}
                />
                {data.ledger.irrigationEvents === 0 && (
                  <p className="mt-2 rounded-lg border border-amber/30 bg-amber-soft/50 px-2.5 py-1.5 text-[11.5px] text-[#92400e]">
                    No water event is recorded for this plot. This is an empty record, not a measured zero.
                  </p>
                )}
                <p className="mt-2.5 text-[11.5px] text-ink-faint">{data.ledger.carbon.note}</p>
              </Panel>

              <Panel
                title="Agmarknet unavailable"
                subtitle="Live mandi arrivals feed is disabled offline"
                badge={<Badge kind="warn">Offline feed</Badge>}
                actions={
                  <a
                    href={data.mandi.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#ced9d2] bg-white px-2.5 py-1 text-[12px] font-medium text-green-800 hover:bg-paper-2"
                  >
                    Agmarknet portal
                    <ExternalLink size={12} />
                  </a>
                }
              >
                <p className="text-[12.5px] leading-relaxed text-ink-soft">{data.mandi.note}</p>
              </Panel>
            </div>
          </div>

          <div className="grid gap-3 xl:grid-cols-2">
            <Panel
              title="7-day weather forecast"
              subtitle="Open-Meteo daily reference ET₀ & precipitation (kept separate from season ledger)"
              actions={<Chip tone="sky">7-day window</Chip>}
            >
              {weatherData.length > 0 ? (
                <ChartBox height={190} label="7-day weather forecast chart">
                  <ComposedChart data={weatherData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dce4df" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="rain" name="Rain (mm)" fill="#0284c7" radius={[3, 3, 0, 0]} />
                    <Line type="monotone" dataKey="et0" name="ET0 (mm)" stroke="#0b6e4f" strokeWidth={2} />
                  </ComposedChart>
                </ChartBox>
              ) : (
                <Empty>No daily weather profile available.</Empty>
              )}
            </Panel>

            <Panel
              title="Historical season water vs yield"
              subtitle="Multi-season plot ledger (synthetic history)"
              actions={
                <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-faint">
                  <Sprout size={13} />
                  <TrendingUp size={13} />
                  Seasonal span
                </span>
              }
            >
              {seasonSeries.length > 0 ? (
                <ChartBox height={190} label="Historical seasons chart">
                  <BarChart data={seasonSeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dce4df" />
                    <XAxis dataKey="span" tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: "#4e6158" }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="yieldTHa" name="Yield (t/ha)" fill="#0b6e4f" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="right" dataKey="waterM3" name="Water (m3)" fill="#d97706" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ChartBox>
              ) : (
                <Empty>No historical season entries recorded for this plot.</Empty>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
