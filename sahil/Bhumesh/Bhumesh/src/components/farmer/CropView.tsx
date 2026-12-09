"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { t } from "@/lib/i18n";
import { fmtConf, fmtNum, hhmm } from "@/lib/format";
import { fertiliserRecommendation } from "@/lib/agronomy";
import { thumbnailDataUrl } from "@/lib/diagnosis-save";
import { usePhotoSave } from "./usePhotoSave";
import { RequestLane, type RequestToken } from "./safety";
import {
  cautionText,
  knownClassLabel,
  splitStageKey,
  sprayReasonText,
} from "./messages";
import { DISEASE_BY_CODE } from "@/lib/types";
import type { Prediction } from "@/lib/ml/inference";
import { ActionButton, Note, Section, Tag, ValueRow } from "./ui";
import {
  classLabel,
  cropName,
  fmtAgo,
  fmtDateShort,
  leafVerdict,
  latestDiagnosisFor,
  paddyClasses,
  stageName,
  type FarmerViewProps,
} from "./model";

type Phase = "idle" | "running" | "done" | "error";

/**
 * Crop is where the farmer photographs a leaf and where the existing spray and
 * fertiliser outputs are shown with their limits. Inference runs on the device;
 * only a 320 px thumbnail leaves it, through the same save path as /capture.
 */
export function CropView(props: FarmerViewProps) {
  return <CropPhoto key={props.plot.id} {...props} />;
}

function CropPhoto({ lang, plot, snapshot }: FarmerViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const persistence = usePhotoSave();
  const photos = useRef(new RequestLane());
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const objectUrl = useRef<string | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const paddyOnly = plot.crop === "paddy";
  const latest = latestDiagnosisFor(snapshot, plot.id);

  const clearPhoto = useCallback(() => {
    photos.current.cancel();
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setImageUrl(null);
    setPrediction(null);
    setPhase("idle");
    setError(null);
    persistence.clear();
  }, [persistence.clear]);

  useEffect(() => {
    return () => {
      photos.current.cancel();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  const run = useCallback(
    async (source: HTMLCanvasElement | HTMLImageElement, thumb: string, token: RequestToken) => {
      if (!paddyOnly || !photos.current.current(token)) return;
      setPhase("running");
      setError(null);
      setPrediction(null);
      try {
        const inference = await import("@/lib/ml/inference");
        if (!photos.current.current(token)) return;
        const result = await inference.predict(source);
        if (!photos.current.current(token)) return;
        setPrediction(result);
        setPhase("done");
        await persistence.save(thumb, {
          plotId: plot.id,
          classCode: result.classCode,
          confidence: result.confidence,
          abstained: result.abstained,
          oodScore: result.oodScore,
          top3: inference.toWireTop3(result.top3),
          latencyMs: result.latencyMs,
          source: "gateway",
        });
      } catch (e) {
        if (!photos.current.current(token)) return;
        setError(e instanceof Error ? e.message : "inference failed");
        setPhase("error");
      }
    },
    [paddyOnly, persistence.save, plot.id],
  );

  const onFile = useCallback(
    (file: File) => {
      if (!paddyOnly) return;
      const token = photos.current.begin();
      persistence.clear();
      const url = URL.createObjectURL(file);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = url;
      setImageUrl(url);
      setPrediction(null);
      setPhase("running");
      setError(null);
      const image = new Image();
      image.onload = () => {
        if (!photos.current.current(token)) return;
        try { void run(image, thumbnailDataUrl(image) ?? "", token); }
        catch { if (photos.current.current(token)) { setError("photo"); setPhase("error"); } }
      };
      image.onerror = () => {
        if (!photos.current.current(token)) return;
        setError("photo");
        setPhase("error");
      };
      image.src = url;
    },
    [run, paddyOnly, persistence.clear],
  );

  const resultLabel = prediction
    ? (() => {
        const known = DISEASE_BY_CODE.get(prediction.classCode);
        return known ? classLabel(lang, known) : tr("safety.unknownClass");
      })()
    : null;
  const verdict = prediction ? leafVerdict(prediction.abstained, prediction.classCode) : null;

  const fertiliser = fertiliserRecommendation(plot.soilCard, plot.crop, 45, plot.areaHa);
  const spray = snapshot.spray.filter((window) => window.verdict !== "avoid").slice(0, 2);
  const blockedReasons =
    spray.length === 0
      ? Array.from(
          new Set(
            snapshot.spray
              .filter((w) => w.verdict === "avoid")
              .flatMap((w) => w.reasons),
          ),
        ).slice(0, 3)
      : [];

  return (
    <div className="farmer-view-grid">
      <Section title={tr("crop.stage")} hint={tr("crop.stageValue", {
        crop: cropName(lang, plot.crop),
        variety: plot.variety,
      })}>
        <dl>
          <ValueRow
            label={tr("crop.stageLabel")}
            value={stageName(lang, plot.growthStage)}
          />
          <ValueRow label={tr("crop.sownLabel")} value={fmtDateShort(lang, plot.sowingDate)} />
          <ValueRow label={tr("more.area")} value={tr("field.area", { area: fmtNum(plot.areaHa, 2) })} />
        </dl>
      </Section>

      <Section
        title={tr("crop.leaf")}
        hint={tr("crop.leafHint")}
        aside={<Tag tone="neutral">{tr("crop.onDevice")}</Tag>}
      >
        {!paddyOnly && (
          <Note tone="attention" className="mb-3">
            {tr("crop.unsupported", { crop: cropName(lang, plot.crop) })}
          </Note>
        )}

        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={tr("crop.photoAlt")}
            className="mb-3 block max-h-80 w-full rounded-[10px] border border-farmer-divider bg-farmer-canvas object-contain"
          />
        )}

        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = "";
          }}
        />

        <div className="flex flex-wrap gap-2">
          <ActionButton
            tone="primary"
            onClick={() => cameraRef.current?.click()}
            disabled={!paddyOnly || phase === "running" || persistence.state.busy}
          >
            {tr("crop.openCamera")}
          </ActionButton>
          <ActionButton
            onClick={() => galleryRef.current?.click()}
            disabled={!paddyOnly || phase === "running" || persistence.state.busy}
          >
            {tr("crop.choosePhoto")}
          </ActionButton>
          {(imageUrl || prediction) && (
            <ActionButton onClick={clearPhoto}>
              {tr("crop.retake")}
            </ActionButton>
          )}
        </div>

        {phase === "running" && <Note className="mt-3">{tr("crop.running")}</Note>}
        {phase === "error" && error && (
          <Note tone="danger" className="mt-3">
            {error === "photo" ? tr("crop.photoError") : tr("safety.inferFailed")}
          </Note>
        )}

        {prediction && verdict && (
          <div className="mt-3 rounded-[10px] border border-farmer-divider bg-farmer-canvas/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Tag tone={verdict === "accepted" ? "positive" : verdict === "uncertain" ? "attention" : "neutral"}>
                {verdict === "accepted"
                  ? tr("crop.accepted")
                  : verdict === "uncertain"
                    ? tr("crop.uncertain")
                    : tr("crop.notLeaf")}
              </Tag>
              <Tag tone="neutral">
                {tr("crop.confidence")} {fmtConf(prediction.confidence)}
              </Tag>
              <Tag tone="neutral">
                {tr("crop.ood")} {fmtNum(prediction.oodScore, 2)}
              </Tag>
              <Tag tone="neutral">{prediction.latencyMs} ms</Tag>
            </div>
            <p className="mt-2 text-[18px] font-medium leading-7 text-farmer-ink">
              {verdict === "not-leaf" ? tr("crop.notLeaf") : resultLabel}
            </p>
            {verdict === "uncertain" && (
              <div className="mt-1">
                <p className="text-[14px] leading-[22px] text-farmer-ink-soft">
                  {tr("crop.tentative")}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {prediction.top3.map((row) => {
                    const known = DISEASE_BY_CODE.get(row.code);
                    return (
                      <li
                        key={row.code}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] leading-[22px] text-farmer-ink-soft"
                      >
                        <span className="min-w-0 flex-1">{known ? classLabel(lang, known) : tr("safety.unknownClass")}</span>
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-farmer-divider/60" aria-hidden>
                          <span className="block h-full rounded-full bg-farmer-action" style={{ width: `${row.p * 100}%` }} />
                        </span>
                        <span className="tabular w-12 text-right font-medium text-farmer-ink">{fmtConf(row.p)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {prediction.abstainReason && (
              <div className="mt-2">
                <p className="text-[12px] leading-[18px] text-farmer-ink-soft">
                  {tr("crop.reason")}
                </p>
                <p className="text-[14px] leading-[22px] text-farmer-ink">
                  {cautionText(lang, prediction.abstainReason)}
                </p>
              </div>
            )}
            <p className="mt-2 text-[12px] leading-[18px] text-farmer-ink-soft">
              {tr("crop.modelNote")}
            </p>
            <div className="mt-2 text-[14px] leading-[22px]">
              {persistence.state.busy ? (
                <span className="text-farmer-ink-soft">{tr("crop.saving")}</span>
              ) : persistence.state.error ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-farmer-danger">
                    {cautionText(lang, persistence.state.error, "save")}
                  </span>
                  <ActionButton size="sm" onClick={() => void persistence.retry()}>
                    {tr("crop.retrySave")}
                  </ActionButton>
                </div>
              ) : persistence.state.saved ? (
                <span className="text-farmer-action">{tr("crop.saved")}</span>
              ) : null}
            </div>
          </div>
        )}

        <Note className="mt-3">{tr("crop.privacy")}</Note>
      </Section>

      <Section title={tr("crop.latest")}>
        {latest ? (
          <dl>
            <ValueRow
              label={tr("crop.result")}
              value={knownClassLabel(lang, latest.classCode)}
            />
            <ValueRow
              label={tr("crop.confidence")}
              value={fmtConf(latest.confidence)}
              hint={
                latest.abstained
                  ? tr("crop.uncertain")
                  : latest.classCode === 6
                    ? tr("crop.notLeaf")
                    : undefined
              }
            />
            <ValueRow
              label={tr("crop.recorded")}
              value={fmtAgo(lang, snapshot.now, latest.timestamp)}
            />
          </dl>
        ) : (
          <Note>{tr("crop.noDiagnosis")}</Note>
        )}
      </Section>

      <Section title={tr("crop.spray")} hint={tr("crop.spraySource")}>
        {spray.length === 0 ? (
          <div>
            <Note>{tr("crop.sprayNone")}</Note>
            {blockedReasons.length > 0 && (
              <ul className="mt-2 space-y-1 text-[13px] leading-5 text-farmer-attention">
                {blockedReasons.map((reason) => (
                  <li key={reason}>· {sprayReasonText(lang, reason)}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {spray.map((window) => (
              <li
                key={`${window.start}-${window.end}`}
                className="rounded-[10px] border border-farmer-divider px-3 py-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular text-[16px] font-medium leading-6 text-farmer-ink">
                    {tr("crop.sprayWindow", { start: hhmm(window.start), end: hhmm(window.end) })}
                  </span>
                  <Tag tone={window.verdict === "best" ? "positive" : "attention"}>
                    {window.verdict === "best" ? tr("crop.sprayBest") : tr("crop.sprayPossible")}
                  </Tag>
                </div>
                <p className="tabular mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                  {tr("crop.sprayConditions", {
                    wind: fmtNum(window.windKmh, 0),
                    temp: fmtNum(window.tempC, 0),
                    rain: fmtNum(window.rainMm, 1),
                  })}
                </p>
                {window.reasons.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[13px] leading-5 text-farmer-attention">
                    {window.reasons.map((reason) => (
                      <li key={reason}>· {sprayReasonText(lang, reason)}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        <Note className="mt-2">{tr("crop.sprayLimits")}</Note>
      </Section>

      <Section
        title={tr("crop.fert")}
        hint={tr("crop.fertTarget", { yield: fertiliser.targetYieldQHa, area: fmtNum(plot.areaHa, 2) })}
      >
        <dl>
          <ValueRow
            label={tr("crop.fertN")}
            value={`${fmtNum(fertiliser.nKgPlot, 1)} kg`}
            hint={`${fmtNum(fertiliser.nKgHa, 1)} kg/ha`}
          />
          <ValueRow
            label={tr("crop.fertP")}
            value={`${fmtNum(fertiliser.p2o5KgPlot, 1)} kg`}
            hint={`${fmtNum(fertiliser.p2o5KgHa, 1)} kg/ha`}
          />
          <ValueRow
            label={tr("crop.fertK")}
            value={`${fmtNum(fertiliser.k2oKgPlot, 1)} kg`}
            hint={`${fmtNum(fertiliser.k2oKgHa, 1)} kg/ha`}
          />
          <ValueRow label={tr("crop.fertUrea")} value={`${fmtNum(fertiliser.ureaKgPlot, 1)} kg`} />
          <ValueRow label={tr("crop.fertDap")} value={`${fmtNum(fertiliser.dapKgPlot, 1)} kg`} />
          <ValueRow label={tr("crop.fertMop")} value={`${fmtNum(fertiliser.mopKgPlot, 1)} kg`} />
        </dl>
        <h3 className="mt-3 text-[14px] font-medium leading-[22px] text-farmer-ink">
          {tr("crop.fertSplit")}
        </h3>
        {plot.crop !== "wheat" ? <Note tone="attention">{tr("safety.splitWithheld")}</Note> : <ul className="mt-1 space-y-1">
          {fertiliser.splitPlan.map((row) => (
            <li
              key={row.stage}
              className="flex flex-wrap justify-between gap-x-3 text-[14px] leading-[22px] text-farmer-ink-soft"
            >
              <span>{splitStageKey(row.stage) ? tr(splitStageKey(row.stage)!) : tr("safety.splitWithheld")}</span>
              <span className="tabular">{fmtNum(row.ureaKgPlot, 1)} kg</span>
            </li>
          ))}
        </ul>}
        <Note className="mt-2">{tr("crop.fertLimits")}</Note>
      </Section>

      <Section title={tr("crop.guide")} hint={tr("crop.guideNote")}>
        <ul className="space-y-1">
          {paddyClasses().map((disease) => (
            <li
              key={disease.id}
              className="flex items-center gap-2 text-[14px] leading-[22px] text-farmer-ink"
            >
              <span
                aria-hidden
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: disease.color }}
              />
              {classLabel(lang, disease)}
            </li>
          ))}
        </ul>
        <Link
          href="/expert"
          className="farmer-focus mt-3 inline-flex min-h-12 items-center rounded-[10px] border border-farmer-divider bg-farmer-surface px-4 text-[16px] font-medium text-farmer-ink"
        >
          {tr("crop.expert")}
        </Link>
      </Section>
    </div>
  );
}
