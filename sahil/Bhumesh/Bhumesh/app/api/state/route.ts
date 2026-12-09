import { getSnapshot } from "@/lib/store";
import { startTwinLoop } from "@/lib/twin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  // First reader starts the field twin; it is idempotent and guarded by a global.
  startTwinLoop();
  return Response.json(getSnapshot(), {
    headers: { "Cache-Control": "no-store" },
  });
}
