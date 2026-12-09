import { dryMany, tickMany, tickOnce, twinStatus, startTwinLoop } from "@/lib/twin";
import { getSnapshot } from "@/lib/store";
import { tickSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Advance the server-side twin by one or more ticks.
 *
 * This is what makes the demo one command: the presenter page can pour water and
 * then advance the field until the irrigation decision flips, without a second
 * terminal running the CLI simulator.
 */
export async function POST(request: Request): Promise<Response> {
  let body;
  try {
    body = await parseBody(request, tickSchema, true);
  } catch (error) { return requestError(error); }

  const steps = body.steps;
  startTwinLoop();
  const result = body.drySteps !== undefined
    ? dryMany(body.drySteps, body.dryNodeId)
    : steps > 1
      ? tickMany(steps)
      : tickOnce();
  const snapshot = getSnapshot();

  return Response.json({
    ...result,
    ok: true,
    status: twinStatus(),
    // Return the whole decision: a hand-picked subset silently dropped
    // probeFraction, and the presenter then showed "0.00 probe" right after a
    // pour — the opposite of what the pour is meant to demonstrate.
    decisions: snapshot.decisions,
  });
}

export async function GET(): Promise<Response> {
  return Response.json({ ok: true, status: twinStatus() });
}
