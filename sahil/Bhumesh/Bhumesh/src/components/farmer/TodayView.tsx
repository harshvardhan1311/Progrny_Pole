"use client";

import { CloudRain, Droplets, Landmark, Store, Thermometer, Volume2, Wind } from "lucide-react";
import { t } from "@/lib/i18n";
import { fmtConf, fmtNum, hhmm } from "@/lib/format";
import { cx } from "@/components/ui";
import { Section, Tag, ValueRow, Note, FOCUS } from "./ui";
import { FarmerField3D } from "./FarmerField3D";
import { useSpeech } from "./useSpeech";
import { alertBelongsTo, knownClassLabel, sourceAlertText, todaySpeech } from "./messages";
import {
  alertRole,
  alertText,
  commandForNode,
  cropName,
  diseaseLabel,
  fmtAgo,
  fmtDateShort,
  latestDecision,
  latestDiagnosisFor,
  type FarmerViewProps,
} from "./model";

export function TodayView({ lang, plot, pole, snapshot, onNavigate, onOpenService }: FarmerViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);

  const daily = snapshot.weather.daily;
  const today = daily.length > 0 ? daily[daily.length - 1] : null;
  const previous = daily.slice(-4, -1).reverse();
  const decision = latestDecision(snapshot, plot.id);
  const alerts = snapshot.alerts.filter((alert) => alertBelongsTo(alert, plot.id));
  const spray =
    snapshot.spray.find((window) => window.verdict === "best") ??
    snapshot.spray.find((window) => window.verdict === "possible") ??
    null;
  const diagnosis = latestDiagnosisFor(snapshot, plot.id);
  const command = commandForNode(snapshot, pole?.nodeId ?? null);
  const reading = pole ? snapshot.latest?.[String(pole.nodeId)] ?? null : null;

  const irrigate = Boolean(decision?.shouldIrrigate);
  const leadTitle = !decision
    ? tr("today.leadNone")
    : irrigate
      ? tr("today.leadWater")
      : tr("today.leadHold");
  const leadBody = !decision
    ? tr("today.leadNoneBody")
    : tr(irrigate ? "today.leadWaterBody" : "today.leadHoldBody", {
        stored: fmtNum(decision.storedMm, 1),
        threshold: fmtNum(decision.madMm, 1),
      });

  const irrigationJob = !decision
    ? "—"
    : irrigate
      ? tr("today.jobIrrigationValue", {
          minutes: fmtNum(decision.minutes, 0),
          litres: fmtNum(decision.litres, 0),
        })
      : tr("today.jobIrrigationHold");
  const leafJob = diagnosis
    ? tr("today.jobLeafRecent", {
        label: knownClassLabel(lang, diagnosis.classCode),
        confidence: fmtConf(diagnosis.confidence),
      })
    : tr("today.jobLeafValue");
  const sprayJob = spray
    ? tr("today.jobSprayValue", { start: hhmm(spray.start), end: hhmm(spray.end) })
    : tr("today.jobSprayNone");

  const speech = useSpeech(lang, plot.id);
  const spoken = todaySpeech(lang, decision, alerts, plot.id);
  const hindiSpoken = todaySpeech("hi", decision, alerts, plot.id);

  const jobs: { label: string; value: string; tab: "water" | "crop" }[] = [
    { label: tr("today.jobIrrigation"), value: irrigationJob, tab: "water" },
    { label: tr("today.jobLeaf"), value: leafJob, tab: "crop" },
    { label: tr("today.jobSpray"), value: sprayJob, tab: "crop" },
  ];

  const heroStored = decision?.storedMm ?? plot.storedMm;
  const heroThreshold = decision?.madMm ?? null;
  const heroTaw = decision?.tawMm ?? plot.tawMm;
  const heroPct = heroTaw > 0 ? Math.min(100, (heroStored / heroTaw) * 100) : 0;
  const heroThresholdPct =
    heroThreshold !== null && heroTaw > 0 ? Math.min(100, (heroThreshold / heroTaw) * 100) : null;

  const openServiceShortcut = (service: "schemes" | "market" | "ledger") => {
    if (onOpenService) onOpenService(service);
    else onNavigate("more");
  };

  return (
    <div className="farmer-view-grid">
      <section className="farmer-hero p-5 sm:p-6" aria-labelledby="today-lead">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-[13px] font-medium leading-5 text-[#c8ded4]">
            {plot.name.split(" · ")[0]} · {fmtDateShort(lang, today?.date)}
          </p>
          <h2
            id="today-lead"
            className={cx(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[12px] font-medium leading-[18px]",
              irrigate
                ? "border-[#fbbf24]/50 bg-[#fbbf24]/20 text-[#fde68a]"
                : "border-[#a7e4cf]/40 bg-[#a7e4cf]/15 text-[#d1fae5]",
            )}
          >
            {leadTitle}
          </h2>
        </div>

        <div className="mt-3 flex flex-wrap items-baseline gap-2">
          <span className="tabular text-[40px] font-semibold leading-none text-white">
            {fmtNum(heroStored, 1)}
            <span className="ml-1.5 text-[18px] font-normal text-[#c8ded4]">mm</span>
          </span>
        </div>

        <div
          className="mt-4"
          role="meter"
          aria-label={tr("water.gauge")}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, Math.round(heroTaw))}
          aria-valuenow={Math.round(heroStored)}
        >
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/20" aria-hidden>
            <div
              className={cx("h-full rounded-full", irrigate ? "bg-[#f59e0b]" : "bg-[#34d399]")}
              style={{ width: `${heroPct}%` }}
            />
            {heroThresholdPct !== null && (
              <div className="absolute top-0 h-full w-0.5 bg-white" style={{ left: `${heroThresholdPct}%` }} />
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-[12px] leading-[18px] text-[#c8ded4]">
            <span>{tr("water.stored")}</span>
            {heroThreshold !== null && (
              <span>{tr("water.threshold")} {fmtNum(heroThreshold, 1)} mm</span>
            )}
          </div>
        </div>

        <p className="mt-3 text-[16px] leading-6 text-[#edf5f1]">{leadBody}</p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate("water")}
            className={cx(
              FOCUS,
              "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-[16px] font-semibold leading-6 text-farmer-action-deep shadow-xs hover:bg-[#edf5f1]",
            )}
          >
            <Droplets size={17} aria-hidden />
            {tr("today.review")}
          </button>
          <button
            type="button"
            onClick={() => (speech.speaking ? speech.stop() : speech.speak(spoken, hindiSpoken))}
            className={cx(
              FOCUS,
              "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 text-[16px] font-medium leading-6 text-white hover:bg-white/20",
            )}
          >
            <Volume2 size={17} aria-hidden />
            {speech.speaking ? tr("today.listening") : tr("action.listen")}
          </button>
        </div>

        {speech.note && <p className="mt-2 text-[13px] leading-5 text-[#c8ded4]">{speech.note}</p>}
        <p className="mt-2 text-[12px] leading-[18px] text-[#b4cfc3]">{tr("today.listenHint")}</p>
        {lang === "doi" && (
          <Note tone="attention" className="mt-3 bg-white text-farmer-ink">
            {tr("lang.dogriSpeech")}
          </Note>
        )}
      </section>

      <FarmerField3D
        lang={lang}
        plot={plot}
        pole={pole}
        reading={reading}
        decision={decision}
        valveOpen={command?.valve === "open"}
      />

      <Section
        title={tr("today.weather")}
        hint={tr("today.weatherProfile")}
        aside={<Tag tone="sim">{tr("state.simulated")}</Tag>}
      >
        {today ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-farmer-divider/80 bg-farmer-canvas/80 p-2.5">
                <div className="flex items-center gap-1 text-[12px] text-farmer-ink-soft">
                  <Thermometer size={13} aria-hidden />
                  <span>°C</span>
                </div>
                <div className="tabular mt-1 text-[17px] font-semibold text-farmer-ink">
                  {fmtNum(today.tMin, 0)}–{fmtNum(today.tMax, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-farmer-divider/80 bg-farmer-canvas/80 p-2.5">
                <div className="flex items-center gap-1 text-[12px] text-farmer-ink-soft">
                  <Wind size={13} aria-hidden />
                  <span>km/h</span>
                </div>
                <div className="tabular mt-1 text-[17px] font-semibold text-farmer-ink">
                  {fmtNum(today.windMs * 3.6, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-farmer-divider/80 bg-farmer-canvas/80 p-2.5">
                <div className="flex items-center gap-1 text-[12px] text-farmer-ink-soft">
                  <CloudRain size={13} aria-hidden />
                  <span>mm</span>
                </div>
                <div className="tabular mt-1 text-[17px] font-semibold text-farmer-ink">
                  {fmtNum(today.rainMm, 1)}
                </div>
              </div>
            </div>

            {previous.length > 0 && (
              <>
                <h3 className="mt-3 text-[13px] font-medium text-farmer-ink-soft">
                  {tr("today.weatherOutlook")}
                </h3>
                <ul className="mt-1.5 space-y-1">
                  {previous.map((day) => (
                    <li
                      key={day.date}
                      className="tabular flex items-center justify-between text-[13.5px] leading-5 text-farmer-ink-soft"
                    >
                      <span>{fmtDateShort(lang, day.date)}</span>
                      <span>
                        {fmtNum(day.tMin, 1)}–{fmtNum(day.tMax, 1)} °C · {fmtNum(day.rainMm, 1)} mm
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <Note>{tr("today.leadNoneBody")}</Note>
        )}
      </Section>

      <Section title={tr("today.attention")}>
        {alerts.length === 0 ? (
          <Note>{tr("today.attentionNone")}</Note>
        ) : (
          <ul className="space-y-3">
            {alerts.slice(0, 2).map((alert) => {
              const role = alertRole(alert, plot.id);
              return (
                <li
                  key={alert.id}
                  className="rounded-xl border border-farmer-attention/30 bg-farmer-attention-soft/50 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag tone="attention">
                      {role === "source" ? tr("today.alertSource") : tr("today.alertRecipient")}
                    </Tag>
                    <Tag tone={alert.tier === "alert" ? "danger" : "neutral"}>
                      {alert.tier === "alert" ? tr("more.alertsAlert") : tr("more.alertsWatch")}
                    </Tag>
                    <span className="text-[12px] leading-[18px] text-farmer-ink-soft">
                      {fmtAgo(lang, snapshot.now, alert.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[15px] leading-6 text-farmer-ink">
                    {role === "source" ? sourceAlertText(lang, diseaseLabel(lang, alert)) : alertText(lang, alert, diseaseLabel(lang, alert))}
                  </p>
                  <p className="mt-1 text-[13.5px] leading-5 text-farmer-ink-soft">
                    <span className="font-medium">{tr("today.inspect")}: </span>
                    {tr("today.inspectBody", { crop: cropName(lang, plot.crop) })}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title={tr("today.jobs")}>
        <ul className="divide-y divide-farmer-divider/70">
          {jobs.map((job) => (
            <li key={job.label}>
              <button
                type="button"
                onClick={() => onNavigate(job.tab)}
                className={cx(
                  FOCUS,
                  "flex min-h-12 w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-left hover:bg-farmer-canvas",
                )}
              >
                <span className="text-[14px] leading-[22px] text-farmer-ink-soft">{job.label}</span>
                <span className="tabular text-[15px] font-medium leading-6 text-farmer-ink">
                  {job.value}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!diagnosis && (
          <Note tone="attention" className="mt-3">
            {tr("today.noDiagnosis")}
          </Note>
        )}
      </Section>

      <Section title={tr("services.title")} hint={tr("services.hint")}>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => openServiceShortcut("schemes")}
            className={cx(
              FOCUS,
              "flex min-h-12 items-center gap-2.5 rounded-xl border border-farmer-divider bg-farmer-canvas/80 px-3 py-2 text-left hover:bg-farmer-positive/60",
            )}
          >
            <Landmark size={18} className="shrink-0 text-farmer-action" aria-hidden />
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-5 text-farmer-ink [overflow-wrap:anywhere]">
                {tr("services.schemes")}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openServiceShortcut("market")}
            className={cx(
              FOCUS,
              "flex min-h-12 items-center gap-2.5 rounded-xl border border-farmer-divider bg-farmer-canvas/80 px-3 py-2 text-left hover:bg-farmer-positive/60",
            )}
          >
            <Store size={18} className="shrink-0 text-farmer-action" aria-hidden />
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-5 text-farmer-ink [overflow-wrap:anywhere]">
                {tr("services.market")}
              </span>
            </span>
          </button>
        </div>
      </Section>

      <Section title={tr("today.notes")}>
        {diagnosis || (command && command.updatedAt > 0) ? (
          <dl>
            <ValueRow
              label={tr("today.jobLeaf")}
              value={fmtAgo(lang, snapshot.now, diagnosis?.timestamp)}
            />
            <ValueRow
              label={tr("water.title")}
              value={fmtAgo(lang, snapshot.now, command && command.updatedAt > 0 ? command.updatedAt : null)}
            />
            <ValueRow
              label={tr("today.jobIrrigation")}
              value={fmtAgo(lang, snapshot.now, decision?.timestamp)}
            />
          </dl>
        ) : (
          <Note>{tr("today.notesNone")}</Note>
        )}
      </Section>

      <p className="px-1 text-[12px] leading-[18px] text-farmer-ink-soft">{tr("today.sourceLine")}</p>
    </div>
  );
}
