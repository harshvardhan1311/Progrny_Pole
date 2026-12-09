import fs from "node:fs/promises";
import path from "node:path";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fixed artifact paths keep Next's file tracing out of the whole project tree. */
export async function GET(): Promise<Response> {
  const [headText, reportText, modelCard, fixtureText, evaluationText] = await Promise.all([
    fs.readFile(path.join(process.cwd(), "public/models/head.json"), "utf8").catch(() => null),
    fs.readFile(path.join(process.cwd(), "ml/report.json"), "utf8").catch(() => null),
    fs.readFile(path.join(process.cwd(), "ml/MODEL_CARD.md"), "utf8").catch(() => null),
    fs.readFile(path.join(process.cwd(), "public/fixtures/credits.json"), "utf8").catch(() => null),
    fs.readFile(path.join(process.cwd(), "ml/evaluation.json"), "utf8").catch(() => null),
  ]);
  const parse = (text: string | null) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
  const head = parse(headText);
  return Response.json({ ok: Boolean(head), head, report: parse(reportText), modelCard, fixtures: parse(fixtureText), evaluation: parse(evaluationText), note: head ? null : "Model artifacts not built. Run npm run ml:fetch then npm run ml:train." }, { headers: { "Cache-Control": "no-store" } });
}
