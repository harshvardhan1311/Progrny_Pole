import { z } from "zod";
import { listPlots } from "@/lib/store";
import {
  SCHEMES,
  SCHEME_DISCLAIMER,
  SCHEME_GAPS,
  SNAPSHOT_DATE,
} from "@/lib/schemes/data";
import { matchSchemes } from "@/lib/schemes/match";
import { SCHEME_QUESTIONS } from "@/lib/schemes/questions";
import type { SchemeProfile } from "@/lib/schemes/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Local body schema. Kept here rather than in `src/lib/validation.ts` so this
 * feature does not touch a shared file another agent is editing.
 */
const schemeRequestSchema = z
  .object({
    plotId: z.string().min(1).max(64),
    answers: z.record(z.union([z.boolean(), z.null()])),
  })
  .strict();

const NO_STORE = { "Cache-Control": "no-store" };

/** Plot-derived profile. No Aadhaar number, land-record ID or bank detail is read. */
function profileFromPlot(plot: {
  crop: SchemeProfile["crops"][number];
  areaHa: number;
  irrigationSource: string;
  soilCard: unknown;
}): SchemeProfile {
  return {
    state: "J&K",
    district: "Jammu",
    landHa: plot.areaHa,
    crops: [plot.crop],
    irrigated: plot.irrigationSource.trim().length > 0 && plot.irrigationSource !== "rainfed",
    hasSoilCard: Boolean(plot.soilCard),
  };
}

export async function GET(): Promise<Response> {
  return Response.json(
    {
      ok: true,
      schemes: SCHEMES,
      questions: SCHEME_QUESTIONS,
      snapshotDate: SNAPSHOT_DATE,
      disclaimer: SCHEME_DISCLAIMER,
      gaps: SCHEME_GAPS,
    },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const parsed = schemeRequestSchema.safeParse(value);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        error: `invalid request: ${parsed.error.issues[0].message}`,
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const plot = listPlots().find((candidate) => candidate.id === parsed.data.plotId);
  if (!plot) return Response.json({ ok: false, error: "unknown plot" }, { status: 404 });

  const profile = profileFromPlot(plot);
  const evaluationDate = new Date().toISOString().slice(0, 10);
  const matches = matchSchemes(profile, parsed.data.answers, evaluationDate);

  return Response.json({ ok: true, profile, matches, evaluationDate }, { headers: NO_STORE });
}
