import fs from "node:fs/promises";
import path from "node:path";
import { shotSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHOTS = path.join(process.cwd(), ".data", "shots");
const MAX_BYTES = 400_000;

function safeId(id: string): string | null {
  return /^[a-z0-9-]{6,64}$/i.test(id) ? id : null;
}

/**
 * Stores the leaf photograph next to the diagnosis that refers to it.
 *
 * The expert needs to see the same picture the model abstained on, and the
 * field identity should keep the evidence. The image is a 320 px JPEG thumbnail
 * (a few kB), written to disk and served back by id — it never enters the
 * `/api/state` payload.
 */
export async function POST(request: Request): Promise<Response> {
  let body;
  try {
    body = await parseBody(request, shotSchema);
  } catch (error) { return requestError(error); }

  const id = body.id ? safeId(body.id) : null;
  if (!id) return Response.json({ ok: false, error: "invalid id" }, { status: 400 });

  const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl ?? "");
  if (!match) return Response.json({ ok: false, error: "expected a base64 image data URL" }, { status: 400 });

  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return Response.json({ ok: false, error: "invalid JPEG" }, { status: 400 });
  // Read the bounded JPEG SOF dimensions before saving; originals are not accepted.
  let validSize = false;
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) break;
    const marker = bytes[at + 1], length = bytes.readUInt16BE(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) break;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) { validSize = bytes.readUInt16BE(at + 5) === 320 && bytes.readUInt16BE(at + 7) === 320; break; }
    at += 2 + length;
  }
  if (!validSize) return Response.json({ ok: false, error: "expected a 320px square JPEG thumbnail" }, { status: 400 });
  if (bytes.length > MAX_BYTES) {
    return Response.json({ ok: false, error: `image too large (${bytes.length} B)` }, { status: 413 });
  }

  await fs.mkdir(SHOTS, { recursive: true });
  const ext = match[1] === "png" ? "png" : "jpg";
  await fs.writeFile(path.join(SHOTS, `${id}.${ext}`), bytes);

  return Response.json({ ok: true, imageRef: `/api/shot/${id}?v=${bytes.length}` });
}

export async function GET(): Promise<Response> {
  return Response.json({ ok: false, error: "use POST with { id, dataUrl }" }, { status: 405 });
}
