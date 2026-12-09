import {
  getCommands,
  getWeather,
  listPlots,
  listPoles,
  listSeasons,
  waterTotalsForNode,
} from "@/lib/store";
import {
  MANDI_STATUS,
  MARKET_DISCLAIMER,
  MARKET_SNAPSHOT_DATE,
  mspRowsCurrentFirst,
} from "@/lib/market/data";
import { buildSeasonLedger } from "@/lib/market/ledger";
import type { LedgerWaterTotals } from "@/lib/market/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Aggregate every recorded/proxy event for distinct plot nodes, without a global cap. */
function waterTotalsForPlot(plotId: string): LedgerWaterTotals {
  // Preserve expiry reconciliation previously performed by waterEventsSince.
  getCommands();
  const nodeIds = new Set(
    listPoles()
      .filter((pole) => pole.plotId === plotId)
      .map((pole) => pole.nodeId),
  );
  let count = 0;
  let litres = 0;
  for (const nodeId of nodeIds) {
    const totals = waterTotalsForNode(nodeId);
    count += totals.count;
    litres += totals.litres;
  }
  return { count, litres };
}

export async function GET(request: Request): Promise<Response> {
  const plotId = new URL(request.url).searchParams.get("plotId");
  if (!plotId) {
    return Response.json({ ok: false, error: "plotId is required" }, { status: 400 });
  }

  const plot = listPlots().find((candidate) => candidate.id === plotId);
  if (!plot) return Response.json({ ok: false, error: "unknown plot" }, { status: 404 });

  const weather = getWeather();
  const rainfallMm = weather.daily.reduce((sum, day) => sum + (Number.isFinite(day.rainMm) ? day.rainMm : 0), 0);
  const rainfallWindow = `${weather.daily.length}-day seeded demo window (synthetic, not IMD)`;

  const ledger = buildSeasonLedger({
    plot,
    seasons: listSeasons(),
    waterTotals: waterTotalsForPlot(plot.id),
    rainfallMm,
    rainfallWindow,
  });

  return Response.json(
    {
      ok: true,
      snapshotDate: MARKET_SNAPSHOT_DATE,
      msp: mspRowsCurrentFirst(),
      mandi: MANDI_STATUS,
      ledger,
      disclaimer: MARKET_DISCLAIMER,
    },
    { headers: NO_STORE },
  );
}
