import { getCommands, listPoles, mutateCommand } from "@/lib/store";
import { commandSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  const node = Number(new URL(request.url).searchParams.get("node") ?? "1");
  if (!listPoles().some(pole => pole.nodeId === node)) return Response.json({ ok: false, error: "unknown node" }, { status: 404, headers: NO_STORE });
  const command = getCommands().find(c => c.nodeId === node) ?? null;
  return Response.json({ ok: true, command }, { headers: NO_STORE });
}

/** Gateway/emulated intent only; no connected relay or firmware acknowledgement. */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseBody(request, commandSchema);
    return Response.json(mutateCommand(body), { headers: NO_STORE });
  } catch (error) { return requestError(error); }
}
