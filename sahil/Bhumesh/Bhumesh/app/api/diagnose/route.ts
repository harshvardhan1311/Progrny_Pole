import { saveDiagnosis, logEvent, listPlots, listPoles, listDiagnoses } from "@/lib/store";
import { DISEASE_BY_CODE, type Diagnosis } from "@/lib/types";
import { diagnoseSchema, parseBody, RequestError, requestError } from "@/lib/validation";
import fs from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseBody(request, diagnoseSchema);
    const plot = listPlots().find((p) => p.id === body.plotId);
    if (!plot) throw new RequestError("unknown plot", 404);
    const pole = listPoles().find((p) => p.id === plot.poleId && p.plotId === plot.id);
    if (!pole) throw new RequestError("plot pole not found", 404);
    if (body.poleId && body.poleId !== pole.id) throw new RequestError("pole does not belong to plot");
    if (plot.crop !== "paddy") throw new RequestError("unsupported crop: this prototype diagnoses paddy only");
    if (![0, 3, 4, 6, 7, 255].includes(body.classCode)) throw new RequestError("class not trained for paddy");
    let policyAbstained = true;
    try {
      const head = JSON.parse(await fs.readFile(path.join(process.cwd(), "public/models/head.json"), "utf8"));
      policyAbstained = body.confidence < head.decision.acceptProb || body.oodScore > head.ood.threshold;
    } catch { /* Without a model policy, persist uncertainty, never accepted evidence. */ }
    const id = body.id ?? `diag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const existing = listDiagnoses(200).find((d) => d.id === id);
    if (existing) {
      if (existing.plotId !== plot.id || existing.poleId !== pole.id) throw new RequestError("diagnosis id already belongs to another plot");
      return Response.json({ ok: true, diagnosis: existing, replayed: true });
    }
    const diagnosis: Diagnosis = {
      ...body, id, poleId: pole.id, timestamp: Date.now(),
      className: DISEASE_BY_CODE.get(body.classCode)?.label ?? "Unknown",
      abstained: body.abstained || [6, 255].includes(body.classCode) || policyAbstained,
    };
    saveDiagnosis(diagnosis);
    logEvent(diagnosis.abstained ? "abstain" : "diagnosis",
      `${diagnosis.source === "demo" ? "Synthetic demo association: " : "Model result: "}${diagnosis.className}, ${(diagnosis.confidence * 100).toFixed(0)}%${diagnosis.abstained ? " — abstained; expert photograph " + (diagnosis.imageRef ? "linked" : "not attached") : ""}`,
      { plotId: plot.id });
    return Response.json({ ok: true, diagnosis });
  } catch (error) { return requestError(error); }
}
