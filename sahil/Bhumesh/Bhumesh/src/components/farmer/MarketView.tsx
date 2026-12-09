"use client";

/**
 * Market and season ledger.
 *
 * MSP rows are official, dated procurement prices for the demo crop year. They
 * are never labelled "current market price". The mandi feed was not fetched, so
 * this screen shows that state and an Agmarknet link instead of a price. The
 * ledger keeps recorded/proxy water, seeded rainfall, a past recorded yield and
 * the MSP arithmetic in separate sections; every nullable money field stays
 * "not recorded" rather than becoming zero.
 */

import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { Plot } from "@/lib/types";
import type { MspRow, SeasonLedger } from "@/lib/market/types";
import { ActionButton, Note, Section, Tag, ValueRow } from "./ui";
import { cropName, fmtDateLong } from "./model";
import {
  DEMO_CROP_YEAR,
  FieldLane,
  contextMspRows,
  currentMspRows,
  failureText,
  gradeKey,
  inr,
  mspRowsForCrop,
  readJson,
  seasonPosition,
  seasonPositionKey,
  snapshotIsStale,
  validMarketGet,
  type MarketGet,
  type RequestFailure,
} from "./services";

export interface MarketViewProps {
  lang: Lang;
  plot: Plot;
  initialTab?: "msp" | "ledger";
  onBack: () => void;
}

type Phase = "loading" | "ready" | "error";

export function MarketView({ lang, plot, initialTab = "msp", onBack }: MarketViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const plotId = plot.id;

  const [phase, setPhase] = useState<Phase>("loading");
  const [failure, setFailure] = useState<RequestFailure>("network");
  const [data, setData] = useState<MarketGet | null>(null);
  const [tab, setTab] = useState<"msp" | "ledger">(initialTab);
  const [reloadKey, setReloadKey] = useState(0);
  const reads = useRef(new FieldLane());

  useEffect(() => {
    const token = reads.current.begin(plotId);
    setPhase("loading");
    setFailure("network");
    setData(null);
    void (async () => {
      const result = await readJson<unknown>(
        `/api/market?plotId=${encodeURIComponent(plotId)}`,
        {},
        token.signal,
      );
      if (!reads.current.current(token, plotId)) return;
      if (!result.ok) {
        if (result.failure === "aborted") return;
        setFailure(result.failure);
        setPhase("error");
        return;
      }
      if (!validMarketGet(result.data)) {
        setFailure("invalid-json");
        setPhase("error");
        return;
      }
      setData(result.data);
      setPhase("ready");
    })();
    return () => reads.current.cancel();
  }, [plotId, reloadKey]);

  const stale = data
    ? snapshotIsStale(data.snapshotDate, new Date().toISOString().slice(0, 10))
    : false;

  return (
    <div className="farmer-view-grid">
      <div className="min-w-0">
        <ActionButton onClick={onBack}>{tr("market.back")}</ActionButton>
      </div>

      {lang === "doi" && <Note tone="attention">{tr("services.doiDraft")}</Note>}

      {phase === "loading" && (
        <Section title={tr("market.title")}>
          <Note>{tr("market.loading")}</Note>
        </Section>
      )}

      {phase === "error" && (
        <Section title={tr("market.title")}>
          <Note tone="danger">{failureText(lang, failure)}</Note>
          <div className="mt-3">
            <ActionButton onClick={() => setReloadKey((key) => key + 1)}>
              {tr("action.retry")}
            </ActionButton>
          </div>
        </Section>
      )}

      {phase === "ready" && data && (
        <>
          <Section
            title={tr("market.title")}
            hint={tr("market.subtitle")}
            aside={<Tag tone="emulated">{tr("market.demoYear")}</Tag>}
          >
            <dl>
              <ValueRow label={tr("market.sourceDate")} value={fmtDateLong(lang, data.snapshotDate)} />
              <ValueRow label={tr("market.field")} value={plot.name.split(" · ")[0]} />
              <ValueRow label={tr("market.cropNow")} value={cropName(lang, plot.crop)} />
            </dl>
            {stale && (
              <Note tone="attention" className="mt-2">
                {tr("market.stale")}
              </Note>
            )}
            <Note className="mt-2">{tr("market.disclaimer")}</Note>
            <div className="mt-3 flex flex-wrap gap-2">
              {(["msp", "ledger"] as const).map((entry) => (
                <button
                  key={entry}
                  type="button"
                  aria-pressed={tab === entry}
                  onClick={() => setTab(entry)}
                  className={`farmer-focus inline-flex min-h-11 min-w-0 items-center rounded-[10px] border px-3 text-[14px] font-medium [overflow-wrap:anywhere] ${
                    tab === entry
                      ? "border-farmer-action bg-farmer-positive text-farmer-action"
                      : "border-farmer-divider bg-farmer-surface text-farmer-ink"
                  }`}
                >
                  {tr(`market.tab.${entry}`)}
                </button>
              ))}
            </div>
          </Section>

          {tab === "msp" ? (
            <MspContent lang={lang} plot={plot} data={data} />
          ) : (
            <LedgerContent lang={lang} plot={plot} ledger={data.ledger} />
          )}
        </>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- MSP */

export function MspContent({
  lang,
  plot,
  data,
}: {
  lang: Lang;
  plot: Plot;
  data: Pick<MarketGet, "msp" | "mandi">;
}) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const rows = mspRowsForCrop(data.msp, plot.crop);
  const current = currentMspRows(rows);
  const context = contextMspRows(rows);

  return (
    <>
      <Section
        title={tr("market.mspTitle", { crop: cropName(lang, plot.crop) })}
        hint={tr("market.mspHint")}
        aside={<Tag tone="positive">{tr("market.demoYear")}</Tag>}
      >
        <Note>{tr("market.notCurrent")}</Note>
        {rows.length === 0 ? (
          <Note tone="attention" className="mt-2">
            {tr("market.noRows", { crop: cropName(lang, plot.crop) })}
          </Note>
        ) : (
          <>
            {current.length > 0 && (
              <MspList lang={lang} rows={current} label={tr("market.currentRows")} />
            )}
            {context.length > 0 && (
              <div className="mt-4">
                <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
                  {tr("market.otherSeasons")}
                </h3>
                <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                  {tr("market.otherSeasonsHint")}
                </p>
                <MspList lang={lang} rows={context} label={null} />
              </div>
            )}
          </>
        )}
      </Section>

      <Section
        title={tr("market.mandiTitle")}
        aside={<Tag tone="attention">{tr("market.notLive")}</Tag>}
      >
        <p className="text-[16px] font-semibold leading-6 text-farmer-ink">
          {tr("market.mandiUnavailable")}
        </p>
        <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
          {tr("market.mandiBody")}
        </p>
        <div className="mt-3">
          <a
            href={data.mandi.url}
            target="_blank"
            rel="noreferrer"
            className="farmer-focus inline-flex min-h-12 items-center rounded-[10px] border border-farmer-divider bg-farmer-surface px-4 text-[16px] font-medium text-farmer-action [overflow-wrap:anywhere]"
          >
            {tr("market.mandiLink")}
          </a>
          <Note className="mt-1">{tr("market.mandiLinkHint")}</Note>
        </div>
      </Section>
    </>
  );
}

function MspList({
  lang,
  rows,
  label,
}: {
  lang: Lang;
  rows: readonly MspRow[];
  label: string | null;
}) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  return (
    <div className="mt-2">
      {label && (
        <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">{label}</h3>
      )}
      <ul className="mt-1 divide-y divide-farmer-divider">
        {rows.map((row) => {
          const position = seasonPosition(row.cropYear);
          return (
            <li key={row.id} className="min-w-0 border-l-2 border-farmer-divider py-3 pl-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="min-w-0 text-[16px] font-semibold leading-6 text-farmer-ink [overflow-wrap:anywhere]">
                  {cropName(lang, row.crop)}
                </span>
                <Tag>{tr("market.grade")}: {tr(gradeKey(row.grade))}</Tag>
                <Tag tone={position === "current" ? "positive" : "neutral"}>
                  {tr(seasonPositionKey(position))}
                </Tag>
              </div>
              <p className="tabular mt-1 text-[20px] font-semibold leading-7 text-farmer-ink">
                {inr(lang, row.mspPerQuintalInr, 0)}
                <span className="ml-1 text-[14px] font-normal text-farmer-ink-soft">
                  {tr("market.perQuintal")}
                </span>
              </p>
              <dl className="mt-1">
                <ValueRow label={tr("market.cropYear")} value={row.cropYear} />
                <ValueRow label={tr("market.season")} value={row.season} />
                <ValueRow
                  label={tr("market.announced")}
                  value={fmtDateLong(lang, row.announcedOn)}
                />
                <ValueRow
                  label={tr("market.source")}
                  value={
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noreferrer"
                      className="farmer-focus text-farmer-action underline underline-offset-2 [overflow-wrap:anywhere]"
                    >
                      {row.source}
                    </a>
                  }
                />
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ ledger */

export function LedgerContent({
  lang,
  plot,
  ledger,
}: {
  lang: Lang;
  plot: Plot;
  ledger: SeasonLedger;
}) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const yieldSeason = ledger.yieldSeason;
  const noWater = ledger.irrigationEvents === 0;

  return (
    <>
      <Section title={tr("market.water")} hint={tr("market.waterWindowValue")}>
        <dl>
          <ValueRow
            label={tr("market.waterTotal")}
            value={`${new Intl.NumberFormat(lang === "en" ? "en-IN" : "hi-IN", {
              maximumFractionDigits: 1,
            }).format(ledger.waterLitres)} L`}
          />
          <ValueRow label={tr("market.waterCount")} value={String(ledger.irrigationEvents)} />
        </dl>
        {noWater && (
          <Note tone="attention" className="mt-2">
            {tr("market.waterNone")}
          </Note>
        )}
        <Note className="mt-2">{tr("market.waterNotMeasured")}</Note>
      </Section>

      <Section title={tr("market.rain")}>
        <dl>
          <ValueRow
            label={tr("market.rain")}
            value={
              ledger.rainfallMm === null
                ? tr("market.rainNone")
                : tr("market.rainValue", { mm: ledger.rainfallMm })
            }
          />
        </dl>
        <p className="mt-2 text-[14px] leading-[22px] text-farmer-ink-soft">
          {tr("market.rainOrigin")}
        </p>
        <p className="mt-1 text-[12px] leading-[18px] text-farmer-ink-soft [overflow-wrap:anywhere]">
          {tr("market.rainWindow")}: <span lang="en">{ledger.rainfallWindow}</span>
        </p>
      </Section>

      <Section title={tr("market.yield")} hint={tr("market.yieldNote")}>
        {ledger.yieldTHa === null || !yieldSeason ? (
          <Note tone="attention">
            {tr("market.yieldNone", { crop: cropName(lang, plot.crop) })}
          </Note>
        ) : (
          <dl>
            <ValueRow
              label={tr("market.yieldLabel")}
              value={tr("market.yieldValue", { yield: ledger.yieldTHa })}
            />
            <ValueRow
              label={tr("market.yieldCrop")}
              value={ledger.yieldCrop ? cropName(lang, ledger.yieldCrop) : tr("market.notRecorded")}
            />
            <ValueRow label={tr("market.yieldSeason")} value={yieldSeason.id} />
            <ValueRow
              label={tr("market.yieldDates")}
              value={tr("market.yieldDatesValue", {
                sown: fmtDateLong(lang, yieldSeason.sowingDate),
                harvested: yieldSeason.harvestDate
                  ? fmtDateLong(lang, yieldSeason.harvestDate)
                  : tr("market.notRecorded"),
              })}
            />
          </dl>
        )}
      </Section>

      <Section title={tr("market.arithmetic")} hint={tr("market.arithmeticHint")}>
        <dl>
          <ValueRow
            label={tr("market.mspUsed")}
            value={
              ledger.mspPerQuintalInr === null
                ? tr("market.noMspUsed")
                : tr("market.mspUsedValue", {
                    crop: cropName(lang, ledger.crop),
                    season: ledger.mspSeason ?? tr("market.notRecorded"),
                    price: inr(lang, ledger.mspPerQuintalInr, 0),
                    cropYear: ledger.mspCropYear ?? tr("market.notRecorded"),
                  })
            }
          />
          {ledger.estimatedRevenueAtMspInr === null ? (
            <ValueRow label={tr("market.revenue")} value={tr("market.revenueNone")} />
          ) : (
            <>
              <ValueRow
                label={tr("market.formula")}
                value={tr("market.formulaValue", {
                  yield: ledger.yieldTHa ?? "—",
                  area: ledger.areaHa,
                  msp: inr(lang, ledger.mspPerQuintalInr ?? 0, 0),
                })}
              />
              <ValueRow
                label={tr("market.revenue")}
                value={inr(lang, ledger.estimatedRevenueAtMspInr, 0)}
              />
            </>
          )}
          <ValueRow
            label={tr("market.inputCost")}
            value={
              ledger.estimatedInputCostInr === null
                ? tr("market.inputCostNone")
                : inr(lang, ledger.estimatedInputCostInr, 0)
            }
          />
          <ValueRow
            label={tr("market.carbon")}
            value={tr("market.carbonNone")}
          />
        </dl>
        <Note className="mt-2">{tr("market.carbonBody")}</Note>
      </Section>

      <Section title={tr("market.origin")}>
        <dl>
          <ValueRow label={tr("market.origin")} value={tr("market.originValue")} />
          <ValueRow label={tr("market.area")} value={tr("market.areaValue", { area: ledger.areaHa })} />
          <ValueRow label={tr("market.demoYear")} value={DEMO_CROP_YEAR} />
        </dl>
        <Note className="mt-2">{tr("market.originBody")}</Note>
      </Section>
    </>
  );
}
