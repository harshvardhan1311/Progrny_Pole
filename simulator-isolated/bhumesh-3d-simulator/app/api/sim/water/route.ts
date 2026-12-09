import { addWaterEvent, listPoles } from "@/lib/store";
import { waterSchema, parseBody, RequestError, requestError } from "@/lib/validation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseBody(request, waterSchema);
    const pole = listPoles().find((p) => p.nodeId === body.nodeId);
    if (!pole) throw new RequestError("unknown node", 404);
    if (body.source === "real" && pole.mode !== "live") throw new RequestError("simulated pole cannot record real water");
    return Response.json({ ok: true, event: addWaterEvent(body.nodeId, body.litres, body.source) });
  } catch (error) { return requestError(error); }
}
