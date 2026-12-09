import fs from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHOTS = path.join(process.cwd(), ".data", "shots");

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  if (!/^[a-z0-9-]{6,64}$/i.test(id)) {
    return new Response("bad id", { status: 400 });
  }

  for (const ext of ["jpg", "png"] as const) {
    try {
      const data = await fs.readFile(path.join(SHOTS, `${id}.${ext}`));
      return new Response(new Uint8Array(data), {
        headers: {
          "content-type": ext === "jpg" ? "image/jpeg" : "image/png",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    } catch {
      // try the next extension
    }
  }

  return new Response("not found", { status: 404 });
}
