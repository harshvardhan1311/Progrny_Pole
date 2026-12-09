import { getFaults, waterEventsSince } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The simulator's inbox: water events it has not yet rendered, plus any injected
 * fault from the last 30 seconds. Everything else the simulator needs is in
 * `/api/state`.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const since = Number(params.get("since") ?? "0");
  const now = Date.now();
  const faults = getFaults().filter((f) => now - f.ts < 30_000);
  return Response.json(
    { ok: true, now, water: waterEventsSince(since), faults },
    { headers: { "Cache-Control": "no-store" } },
  );
}
