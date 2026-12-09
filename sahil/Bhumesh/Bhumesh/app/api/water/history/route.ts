import { waterHistory } from "@/lib/store";
import { requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const query = new URL(request.url).searchParams;
    const result = waterHistory(Number(query.get("node") ?? "1"), Number(query.get("limit") ?? "20"), query.get("before") ?? undefined);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return requestError(error); }
}
