import { listDiagnoses, listPlots, saveDiagnosis, logEvent } from "@/lib/store";
import { DISEASE_BY_CODE } from "@/lib/types";
import { expertSchema, parseBody, requestError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Body {
  id?: string;
  verdict?: string;
  classCode?: number;
  note?: string;
}

/**
 * The human half of the abstention loop.
 *
 * When the model says "I do not know", the packet goes to an expert. The expert
 * answers here, and the answer is written back onto the same diagnosis record so
 * the field identity keeps both the machine's opinion and the human's.
 */
export async function POST(request: Request): Promise<Response> {
  let body: Body;
  try {
    body = await parseBody(request, expertSchema);
  } catch (error) { return requestError(error); }

  const id = body.id;
  if (!id) return Response.json({ ok: false, error: "id required" }, { status: 400 });

  const diagnosis = listDiagnoses(200).find((d) => d.id === id);
  if (!diagnosis) return Response.json({ ok: false, error: "diagnosis not found" }, { status: 404 });

  const classCode = body.classCode === undefined ? diagnosis.classCode : Number(body.classCode);
  const disease = DISEASE_BY_CODE.get(classCode);
  const plot = listPlots().find((p) => p.id === diagnosis.plotId);
  if (!plot) return Response.json({ ok: false, error: "unknown plot" }, { status: 404 });
  if (disease && disease.crop !== "any" && disease.crop !== plot.crop) return Response.json({ ok: false, error: "disease host does not match plot crop" }, { status: 400 });
  const verdict =
    body.verdict ??
    (classCode === diagnosis.classCode
      ? `confirmed: ${disease?.label ?? diagnosis.className}`
      : `corrected: ${disease?.label ?? "unknown"}`);

  const updated = saveDiagnosis({
    ...diagnosis,
    classCode,
    className: disease?.label ?? "Unknown",
    expertVerdict: verdict,
    expertNote: body.note,
  });

  logEvent(
    "expert",
    `Expert verdict on ${diagnosis.plotId}: ${verdict}${body.note ? ` — ${body.note}` : ""}`,
    { plotId: diagnosis.plotId },
  );

  return Response.json({ ok: true, diagnosis: updated });
}
