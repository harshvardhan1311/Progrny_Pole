"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LANGS, t } from "@/lib/i18n";
import { compass, fmtNum } from "@/lib/format";
import type { SchemeAnswers } from "@/lib/schemes/types";
import { ActionButton, Note, Section, Tag, ValueRow } from "./ui";
import { SchemesView } from "./SchemesView";
import { MarketView } from "./MarketView";
import { alertBelongsTo, sourceAlertText } from "./messages";
import {
  alertRole,
  alertText,
  cropName,
  diseaseLabel,
  fmtAgo,
  fmtDateShort,
  stageName,
  type FarmerViewProps,
} from "./model";

/**
 * More is the reference shelf: alerts with their source, the two dated
 * government services (scheme readiness and market/MSP with the season ledger),
 * the field and soil record, the season timeline, language, and an explicit
 * account of what this prototype does and does not do. Both services stay
 * inside the five-tab shell; Back returns to this list.
 */
export function MoreView({
  lang,
  plot,
  pole,
  snapshot,
  onOpenLanguage,
  initialService = null,
}: FarmerViewProps & { initialService?: "schemes" | "market" | "ledger" | null }) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const [service, setService] = useState<"schemes" | "market" | "ledger" | null>(initialService);
  const [answersByPlot, setAnswersByPlot] = useState<Record<string, SchemeAnswers>>({});

  useEffect(() => {
    setService(initialService);
  }, [initialService]);
  const alerts = snapshot.alerts.filter((alert) => alertBelongsTo(alert, plot.id));
  const seasons = snapshot.seasons
    .filter((season) => season.plotId === plot.id)
    .slice()
    .sort((a, b) => b.sowingDate.localeCompare(a.sowingDate));
  const native = LANGS.find((entry) => entry.id === lang)?.native ?? lang;
  const soil = plot.soilCard;

  if (service === "schemes") {
    return (
      <SchemesView
        key={plot.id}
        lang={lang}
        plot={plot}
        answers={answersByPlot[plot.id] ?? {}}
        onAnswers={(plotId, next) =>
          setAnswersByPlot((current) => ({ ...current, [plotId]: next }))
        }
        onBack={() => setService(null)}
      />
    );
  }

  if (service === "market" || service === "ledger") {
    return (
      <MarketView
        key={plot.id}
        lang={lang}
        plot={plot}
        initialTab={service === "ledger" ? "ledger" : "msp"}
        onBack={() => setService(null)}
      />
    );
  }

  return (
    <div className="farmer-view-grid">
      <Section title={tr("more.alerts")} hint={tr("more.alertsLimits")}>
        {alerts.length === 0 ? (
          <Note>{tr("more.alertsNone")}</Note>
        ) : (
          <ul className="space-y-3">
            {alerts.map((alert) => {
              const role = alertRole(alert, plot.id);
              const sourcePlot = snapshot.plots.find((entry) => entry.id === alert.plotId);
              return (
                <li
                  key={alert.id}
                  className="rounded-[10px] border border-farmer-attention/30 bg-farmer-attention-soft/40 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag tone="attention">
                      {role === "source" ? tr("more.alertsSource") : tr("more.alertsRecipient")}
                    </Tag>
                    <Tag tone={alert.tier === "alert" ? "danger" : "neutral"}>
                      {alert.tier === "alert" ? tr("more.alertsAlert") : tr("more.alertsWatch")}
                    </Tag>
                    <span className="text-[12px] leading-[18px] text-farmer-ink-soft">
                      {tr("more.alertsTime", { ago: fmtAgo(lang, snapshot.now, alert.timestamp) })}
                    </span>
                  </div>
                  <p className="mt-1 text-[16px] leading-6 text-farmer-ink">
                    {role === "source" ? sourceAlertText(lang, diseaseLabel(lang, alert)) : alertText(lang, alert, diseaseLabel(lang, alert))}
                  </p>
                  <p className="tabular mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                    {tr("more.alertsWind", {
                      speed: fmtNum(alert.windSpeedKmh, 0),
                      dir: compass(alert.windDirDeg),
                    })}
                  </p>
                  {sourcePlot && role === "recipient" && (
                    <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                      {tr("more.alertsFrom", { plot: sourcePlot.name.split(" · ")[0] })}
                    </p>
                  )}
                  <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                    <span className="font-medium">{tr("more.alertsInspect")}: </span>
                    {tr("more.alertsInspectBody", { crop: cropName(lang, plot.crop) })}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section
        title={tr("services.title")}
        hint={tr("services.hint")}
        aside={<Tag tone="emulated">{tr("shell.prototype")}</Tag>}
      >
        <ul className="divide-y divide-farmer-divider">
          <ServiceRow
            label={tr("services.schemes")}
            hint={tr("services.schemesHint")}
            action={tr("services.open")}
            onClick={() => setService("schemes")}
          />
          <ServiceRow
            label={tr("services.market")}
            hint={tr("services.marketHint")}
            action={tr("services.open")}
            onClick={() => setService("market")}
          />
          <ServiceRow
            label={tr("services.ledger")}
            hint={tr("services.ledgerHint")}
            action={tr("services.open")}
            onClick={() => setService("ledger")}
          />
        </ul>
      </Section>

      <Section title={tr("more.field")}>
        <dl>
          <ValueRow label={tr("more.farmer")} value={plot.farmer} />
          <ValueRow label={tr("more.village")} value={plot.village} />
          <ValueRow label={tr("more.plot")} value={plot.name.split(" · ")[0]} />
          <ValueRow
            label={tr("more.crop")}
            value={`${cropName(lang, plot.crop)} · ${plot.variety}`}
            hint={stageName(lang, plot.growthStage)}
          />
          <ValueRow label={tr("more.area")} value={tr("field.area", { area: fmtNum(plot.areaHa, 2) })} />
          <ValueRow label={tr("more.soil")} value={plot.soilType} />
          <ValueRow label={tr("more.waterSource")} value={plot.irrigationSource} />
          <ValueRow label={tr("more.rootZone")} value={`${fmtNum(plot.rootZoneMm, 0)} mm`} />
          <ValueRow
            label={tr("more.pole")}
            value={
              pole
                ? tr("field.poleNode", {
                    pole: pole.id.replace(/[^0-9]/g, ""),
                    node: pole.nodeId,
                  })
                : "—"
            }
          />
          <ValueRow label={tr("more.dataSource")} value={tr("more.dataSourceValue")} />
        </dl>
      </Section>

      <Section
        title={tr("more.soilCard")}
        hint={tr("more.sampled", { date: fmtDateShort(lang, soil.sampledOn) })}
      >
        <dl>
          <ValueRow
            label={tr("soil.ph")}
            value={fmtNum(soil.pH, 1)}
            hint={soil.pH > 8.2 ? <Tag tone="attention" className="ml-1">{tr("soil.flagHighPh")}</Tag> : undefined}
          />
          <ValueRow label={tr("soil.ec")} value={`${fmtNum(soil.ec, 2)} dS/m`} />
          <ValueRow
            label={tr("soil.organicCarbon")}
            value={`${fmtNum(soil.organicCarbon, 2)} %`}
            hint={soil.organicCarbon < 0.5 ? <Tag tone="attention" className="ml-1">{tr("soil.flagLowOc")}</Tag> : undefined}
          />
          <ValueRow label={tr("soil.nitrogen")} value={`${fmtNum(soil.nitrogen, 1)} kg/ha`} />
          <ValueRow label={tr("soil.phosphorus")} value={`${fmtNum(soil.phosphorus, 1)} kg/ha`} />
          <ValueRow label={tr("soil.potassium")} value={`${fmtNum(soil.potassium, 1)} kg/ha`} />
          <ValueRow label={tr("soil.sulphur")} value={`${fmtNum(soil.sulphur, 1)} ppm`} />
          <ValueRow
            label={tr("soil.zinc")}
            value={`${fmtNum(soil.zinc, 2)} ppm`}
            hint={soil.zinc < 0.6 ? <Tag tone="attention" className="ml-1">{tr("soil.flagLowZn")}</Tag> : undefined}
          />
          <ValueRow label={tr("soil.iron")} value={`${fmtNum(soil.iron, 2)} ppm`} />
          <ValueRow label={tr("soil.copper")} value={`${fmtNum(soil.copper, 2)} ppm`} />
          <ValueRow label={tr("soil.manganese")} value={`${fmtNum(soil.manganese, 2)} ppm`} />
          <ValueRow label={tr("soil.boron")} value={`${fmtNum(soil.boron, 2)} ppm`} />
        </dl>
      </Section>

      <Section title={tr("more.season")} hint={tr("more.seasonLimits")}>
        {seasons.length === 0 ? (
          <Note>{tr("more.seasonNone")}</Note>
        ) : (
          <ol className="space-y-3">
            {seasons.map((season) => (
              <li key={season.id} className="border-l-2 border-farmer-divider pl-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag tone={season.harvestDate ? "neutral" : "positive"}>
                    {season.harvestDate ? tr("more.seasonPast") : tr("more.seasonCurrent")}
                  </Tag>
                  <span className="text-[14px] leading-[22px] text-farmer-ink-soft">
                    {cropName(lang, season.crop)} · {season.variety}
                  </span>
                </div>
                <p className="tabular mt-1 text-[14px] leading-[22px] text-farmer-ink">
                  {tr("more.seasonSown", { date: fmtDateShort(lang, season.sowingDate) })}
                  {" · "}
                  {season.harvestDate
                    ? tr("more.seasonHarvest", { date: fmtDateShort(lang, season.harvestDate) })
                    : tr("more.seasonPending")}
                </p>
                {season.yieldTHa !== undefined && (
                  <p className="tabular text-[14px] leading-[22px] text-farmer-ink-soft">
                    {tr("more.seasonYield", { yield: fmtNum(season.yieldTHa, 2) })}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title={tr("more.language")} hint={tr("lang.sheetHint")}>
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="positive">{native}</Tag>
          <ActionButton onClick={onOpenLanguage}>{tr("lang.choose")}</ActionButton>
        </div>
      </Section>

      <details className="farmer-card min-w-0 p-4">
        <summary className="farmer-focus flex cursor-pointer flex-wrap items-center justify-between gap-2 text-[17px] font-semibold text-farmer-ink">
          <span>{tr("more.about")}</span>
          <Tag tone="emulated">{tr("shell.prototype")}</Tag>
        </summary>
        <div className="mt-3 border-t border-farmer-divider/70 pt-3">
          <p className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.aboutBody")}</p>
          <h3 className="mt-3 text-[14px] font-medium leading-[22px] text-farmer-ink">
            {tr("more.capabilities")}
          </h3>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capWater")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capLeaf")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capGuard")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capAlerts")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capSchemes")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.capMarket")}</li>
          </ul>
          <h3 className="mt-3 text-[14px] font-medium leading-[22px] text-farmer-ink">
            {tr("more.gapsTitle")}
          </h3>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapHardware")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapFederation")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapTrap")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapVariety")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapAccuracy")}</li>
            <li className="text-[14px] leading-[22px] text-farmer-ink-soft">{tr("more.gapLoopback")}</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/expert"
              className="farmer-focus inline-flex min-h-12 items-center rounded-[10px] border border-farmer-divider bg-farmer-surface px-4 text-[16px] font-medium text-farmer-ink"
            >
              {tr("more.expert")}
            </Link>
            <Link
              href="/capture"
              className="farmer-focus inline-flex min-h-12 items-center rounded-[10px] border border-farmer-divider bg-farmer-surface px-4 text-[16px] font-medium text-farmer-ink"
            >
              {tr("more.capture")}
            </Link>
          </div>
          <Note className="mt-2">{tr("more.linksHint")}</Note>
        </div>
      </details>
    </div>
  );
}

function ServiceRow({
  label,
  hint,
  action,
  onClick,
}: {
  label: string;
  hint: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="farmer-focus flex min-h-12 w-full items-center justify-between gap-3 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block text-[16px] font-semibold leading-6 text-farmer-ink [overflow-wrap:anywhere]">
            {label}
          </span>
          <span className="mt-0.5 block text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
            {hint}
          </span>
        </span>
        <span className="shrink-0 text-[14px] font-medium leading-[22px] text-farmer-action">
          {action}
        </span>
      </button>
    </li>
  );
}
