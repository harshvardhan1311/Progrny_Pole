import { estimateBatteryCostPct } from "@/lib/deterrence";
import { listPoles, mutateDeterrence, readDeterrence } from "@/lib/store";
import { deterrenceSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** Emulated actuation only. No relay, PIR, siren or strobe is connected. */
export async function GET(request: Request): Promise<Response> {
  const nodeId = Number(new URL(request.url).searchParams.get("node") ?? "1");
  if (!listPoles().some(pole => pole.nodeId === nodeId)) return Response.json({ ok: false, error: "unknown node" }, { status: 404, headers: NO_STORE });
  const { state, events } = readDeterrence(nodeId);
  return Response.json({ ok: true, state, events, batteryCostPct: estimateBatteryCostPct(events[0] ?? null) }, { headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseBody(request, deterrenceSchema);
    const next = mutateDeterrence(body);
    return Response.json({ ...next, batteryCostPct: estimateBatteryCostPct(next.events[0] ?? null) }, { headers: NO_STORE });
  } catch (error) { return requestError(error); }
}
