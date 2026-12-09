import { resetDemo } from "@/lib/store";
import { twinReset } from "@/lib/twin";
import { resetSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try { await parseBody(request, resetSchema, true); }
  catch (error) { return requestError(error); }
  twinReset();
  resetDemo();
  return Response.json({ ok: true, resetAt: Date.now() });
}
