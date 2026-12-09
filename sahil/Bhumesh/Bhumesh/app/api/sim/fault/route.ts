import { setFault, listPoles } from "@/lib/store";
import { faultSchema, parseBody, RequestError, requestError } from "@/lib/validation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseBody(request, faultSchema);
    if (!listPoles().some((p) => p.nodeId === body.nodeId)) throw new RequestError("unknown node", 404);
    return Response.json({ ok: true, fault: setFault(body.nodeId, body.kind) });
  } catch (error) { return requestError(error); }
}
