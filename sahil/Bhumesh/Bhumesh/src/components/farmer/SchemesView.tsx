"use client";

/**
 * Government schemes — a dated readiness checklist, never an eligibility
 * determination. The screen consumes the shipped GET/POST endpoints, keeps
 * answers partitioned by field, and shows dataset gates as read-only facts with
 * their provenance. Switching field remounts this view and aborts any read, so
 * a previous field's answers or verdicts can never appear under the new one.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { Plot } from "@/lib/types";
import type {
  Scheme,
  SchemeAnswers,
  SchemeMatch,
} from "@/lib/schemes/types";
import type { SchemeQuestion } from "@/lib/schemes/questions";
import { ActionButton, FOCUS, Note, Section, Tag, ValueRow } from "./ui";
import { fmtDateLong } from "./model";
import { postOptions } from "./safety";
import {
  FieldLane,
  anyMatchStale,
  failureText,
  localized,
  partitionReasons,
  questionForRule,
  readJson,
  reasonLabel,
  reasonStatusKey,
  ruleForQuestionKey,
  schemeBenefit,
  schemeDocuments,
  schemeGateKey,
  schemeGateNote,
  schemeNotes,
  schemeVerifiedKey,
  schemeWindowKey,
  schemeWindowNote,
  snapshotIsStale,
  validSchemesGet,
  validSchemesPost,
  verdictBody,
  verdictLabel,
  type RequestFailure,
  type SchemesGet,
} from "./services";

export interface SchemesViewProps {
  lang: Lang;
  plot: Plot;
  /** Answers already recorded for this field; the parent keeps one map per field. */
  answers: SchemeAnswers;
  onAnswers: (plotId: string, next: SchemeAnswers) => void;
  onBack: () => void;
}

type Phase = "loading" | "ready" | "error";

export function SchemesView({ lang, plot, answers, onAnswers, onBack }: SchemesViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const plotId = plot.id;

  const [phase, setPhase] = useState<Phase>("loading");
  const [failure, setFailure] = useState<RequestFailure>("network");
  const [data, setData] = useState<SchemesGet | null>(null);
  const [matches, setMatches] = useState<SchemeMatch[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailure, setCheckFailure] = useState<RequestFailure | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reads = useRef(new FieldLane());
  const checks = useRef(new FieldLane());
  const answersRef = useRef<SchemeAnswers>(answers);
  answersRef.current = answers;

  const check = useCallback(async (field: string, next: SchemeAnswers) => {
    const token = checks.current.begin(field);
    setChecking(true);
    setCheckFailure(null);
    const result = await readJson<unknown>(
      "/api/schemes",
      postOptions({ plotId: field, answers: next }),
      token.signal,
    );
    if (!checks.current.current(token, field)) return;
    setChecking(false);
    if (!result.ok) {
      if (result.failure === "aborted") return;
      setMatches(null);
      setCheckFailure(result.failure);
      return;
    }
    if (!validSchemesPost(result.data)) {
      setMatches(null);
      setCheckFailure("invalid-json");
      return;
    }
    setMatches(result.data.matches);
  }, []);

  useEffect(() => {
    const token = reads.current.begin(plotId);
    setPhase("loading");
    setFailure("network");
    setData(null);
    setMatches(null);
    setSelected(null);
    setChecking(false);
    setCheckFailure(null);
    void (async () => {
      const result = await readJson<unknown>("/api/schemes", {}, token.signal);
      if (!reads.current.current(token, plotId)) return;
      if (!result.ok) {
        if (result.failure === "aborted") return;
        setFailure(result.failure);
        setPhase("error");
        return;
      }
      if (!validSchemesGet(result.data)) {
        setFailure("invalid-json");
        setPhase("error");
        return;
      }
      setData(result.data);
      setPhase("ready");
      void check(plotId, answersRef.current);
    })();
    return () => {
      reads.current.cancel();
      checks.current.cancel();
    };
  }, [plotId, reloadKey, check]);

  function answer(key: string, value: boolean | null): void {
    const next = { ...answersRef.current, [key]: value };
    answersRef.current = next;
    onAnswers(plotId, next);
    void check(plotId, next);
  }

  const selectedScheme = data?.schemes.find((scheme) => scheme.id === selected) ?? null;
  const selectedMatch = matches?.find((match) => match.schemeId === selected) ?? null;
  const selectedQuestions = data?.questions.filter((question) => question.schemeId === selected) ?? [];
  const headerStale = data ? snapshotIsStale(data.snapshotDate, new Date().toISOString().slice(0, 10)) : false;
  const rowStale = anyMatchStale(matches ?? []);

  return (
    <div className="farmer-view-grid">
      <div className="min-w-0">
        <ActionButton onClick={selected ? () => setSelected(null) : onBack}>
          {selected ? tr("scheme.backToList") : tr("scheme.back")}
        </ActionButton>
      </div>

      {lang === "doi" && <Note tone="attention">{tr("services.doiDraft")}</Note>}

      {phase === "loading" && (
        <Section title={tr("scheme.title")}>
          <Note>{tr("scheme.loading")}</Note>
        </Section>
      )}

      {phase === "error" && (
        <Section title={tr("scheme.title")}>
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
            title={tr("scheme.title")}
            hint={tr("scheme.subtitle")}
            aside={<Tag tone="emulated">{tr("scheme.readinessOnly")}</Tag>}
          >
            <dl>
              <ValueRow label={tr("scheme.sourceDate")} value={fmtDateLong(lang, data.snapshotDate)} />
              <ValueRow label={tr("scheme.field")} value={plot.name.split(" · ")[0]} />
            </dl>
            {(headerStale || rowStale) && (
              <Note tone="attention" className="mt-2">
                {tr("scheme.stale")}
              </Note>
            )}
            <Note className="mt-2">{tr("scheme.disclaimer")}</Note>
            {checkFailure && (
              <Note tone="danger" className="mt-2">
                {tr("scheme.checkError")} {failureText(lang, checkFailure)}
              </Note>
            )}
            {checking && <Note className="mt-2">{tr("scheme.checking")}</Note>}
            {checkFailure && (
              <div className="mt-2">
                <ActionButton onClick={() => void check(plotId, answersRef.current)}>
                  {tr("action.retry")}
                </ActionButton>
              </div>
            )}
          </Section>

          {selectedScheme ? (
            <SchemeDetail
              lang={lang}
              scheme={selectedScheme}
              match={selectedMatch}
              questions={selectedQuestions}
              answers={answers}
              onAnswer={answer}
              onBack={() => setSelected(null)}
              checking={checking}
              checkFailure={checkFailure}
              onRetryCheck={() => void check(plotId, answersRef.current)}
              stale={headerStale || Boolean(selectedMatch?.stale)}
              snapshotDate={data.snapshotDate}
            />
          ) : (
            <SchemeList
              lang={lang}
              schemes={data.schemes}
              matches={matches}
              stale={headerStale}
              onOpen={setSelected}
            />
          )}

          {data.gaps.length > 0 && (
            <Section title={tr("scheme.gaps")} hint={tr("scheme.gapsHint")}>
              <ul className="list-disc space-y-1 pl-4">
                {data.gaps.map((gap) => (
                  <li
                    key={gap}
                    lang="en"
                    className="text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]"
                  >
                    {gap}
                  </li>
                ))}
              </ul>
              <Note className="mt-2">{tr("scheme.gapsEnglish")}</Note>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- list */

export function SchemeList({
  lang,
  schemes,
  matches,
  stale,
  onOpen,
}: {
  lang: Lang;
  schemes: readonly Scheme[];
  matches: readonly SchemeMatch[] | null;
  stale: boolean;
  onOpen: (id: string) => void;
}) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  if (schemes.length === 0) {
    return (
      <Section title={tr("scheme.list")}>
        <Note>{tr("scheme.empty")}</Note>
      </Section>
    );
  }
  return (
    <Section title={tr("scheme.list")} hint={tr("scheme.listHint")}>
      <ul className="divide-y divide-farmer-divider">
        {schemes.map((scheme) => {
          const match = matches?.find((entry) => entry.schemeId === scheme.id) ?? null;
          return (
            <li
              key={scheme.id}
              className="flex min-w-0 flex-col gap-2 border-l-2 border-farmer-divider py-3 pl-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-semibold leading-6 text-farmer-ink [overflow-wrap:anywhere]">
                  {scheme.name}
                </p>
                <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
                  {localized(lang, scheme.summary)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {match ? (
                    <Tag
                      tone={
                        match.verdict === "likely"
                          ? "positive"
                          : match.verdict === "unlikely"
                            ? "danger"
                            : "attention"
                      }
                    >
                      {verdictLabel(lang, match.verdict)}
                    </Tag>
                  ) : (
                    <Tag>{tr("scheme.verdictNotChecked")}</Tag>
                  )}
                  {(stale || match?.stale) && <Tag tone="attention">{tr("scheme.staleRow")}</Tag>}
                  <Tag tone="emulated">{tr(schemeWindowKey(scheme.window))}</Tag>
                </div>
              </div>
              <div className="shrink-0">
                <ActionButton size="sm" onClick={() => onOpen(scheme.id)}>
                  {tr("scheme.open")}
                </ActionButton>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/* ------------------------------------------------------------------ detail */

export function SchemeDetail({
  lang,
  scheme,
  match,
  questions,
  answers,
  onAnswer,
  onBack,
  checking,
  checkFailure,
  onRetryCheck,
  stale,
  snapshotDate,
}: {
  lang: Lang;
  scheme: Scheme;
  match: SchemeMatch | null;
  questions: readonly SchemeQuestion[];
  answers: SchemeAnswers;
  onAnswer: (key: string, value: boolean | null) => void;
  onBack: () => void;
  checking: boolean;
  checkFailure: RequestFailure | null;
  onRetryCheck: () => void;
  stale: boolean;
  snapshotDate: string;
}) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const partition = match ? partitionReasons(match) : null;
  // Every question the API publishes for this scheme is asked, including the
  // exception questions that a combined rule reads. A question with no direct
  // rule still goes in the POST, and its effect appears in the derived list.
  const controls = questions;
  const derived = (partition?.answers ?? []).filter(
    (rule) => questionForRule(scheme.id, rule.key, questions) === null,
  );
  const documents = schemeDocuments(scheme, lang);
  const notes = schemeNotes(scheme, lang);

  return (
    <Section
      title={scheme.name}
      hint={scheme.authority}
      aside={<Tag tone="emulated">{tr(schemeVerifiedKey(scheme.verified))}</Tag>}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Tag tone="emulated">{tr(schemeWindowKey(scheme.window))}</Tag>
        <Tag tone={scheme.stateGate === "verified" ? "positive" : "attention"}>
          {tr(schemeGateKey(scheme.stateGate))}
        </Tag>
        <Tag>{tr("scheme.sourceDate")}: {fmtDateLong(lang, snapshotDate)}</Tag>
        {stale && <Tag tone="attention">{tr("scheme.staleRow")}</Tag>}
      </div>

      {match ? (
        <div className="mt-3 rounded-[10px] border border-farmer-divider bg-farmer-canvas/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Tag
              tone={
                match.verdict === "likely"
                  ? "positive"
                  : match.verdict === "unlikely"
                    ? "danger"
                    : "attention"
              }
            >
              {verdictLabel(lang, match.verdict)}
            </Tag>
            <span className="text-[12px] leading-[18px] text-farmer-ink-soft">
              {tr("scheme.fetchedOn", { date: fmtDateLong(lang, match.fetchedOn) })}
            </span>
          </div>
          <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink">
            {verdictBody(lang, match.verdict)}
          </p>
        </div>
      ) : (
        <div className="mt-3">
          <Tag>{tr("scheme.verdictNotChecked")}</Tag>
        </div>
      )}

      {checking && <Note className="mt-2">{tr("scheme.checking")}</Note>}
      {checkFailure && (
        <div className="mt-2">
          <Note tone="danger">
            {tr("scheme.checkError")} {failureText(lang, checkFailure)}
          </Note>
          <div className="mt-2">
            <ActionButton onClick={onRetryCheck}>{tr("action.retry")}</ActionButton>
          </div>
        </div>
      )}

      <p className="mt-3 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
        {schemeBenefit(scheme, lang)}
      </p>

      <div className="mt-3">
        <a
          href={scheme.url}
          target="_blank"
          rel="noreferrer"
          className={`${FOCUS} inline-flex min-h-12 items-center rounded-[10px] border border-farmer-divider bg-farmer-surface px-4 text-[16px] font-medium text-farmer-action [overflow-wrap:anywhere]`}
        >
          {tr("scheme.official")}
        </a>
        <Note className="mt-1">{tr("scheme.officialHint")}</Note>
      </div>

      <h3 className="mt-4 text-[16px] font-semibold leading-6 text-farmer-ink">
        {tr("scheme.criteria")}
      </h3>
      <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
        {tr("scheme.criteriaHint")}
      </p>
      {controls.length === 0 ? (
        <Note className="mt-2">{tr("scheme.noQuestions")}</Note>
      ) : (
        <ul className="mt-2 space-y-4">
          {controls.map((question) => {
            const rule = ruleForQuestionKey(scheme.id, question.key, partition?.answers ?? []);
            const hint = question.hint ? localized(lang, question.hint) : null;
            const value = answers[question.key] ?? null;
            return (
              <li key={question.key} className="min-w-0 border-l-2 border-farmer-divider pl-3">
                <fieldset>
                  <legend className="text-[16px] font-medium leading-6 text-farmer-ink [overflow-wrap:anywhere]">
                    {localized(lang, question.label)}
                  </legend>
                  {hint && (
                    <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
                      {hint}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {([
                      ["yes", true, "scheme.answer.yes"],
                      ["no", false, "scheme.answer.no"],
                      ["unknown", null, "scheme.answer.unknown"],
                    ] as const).map(([id, option, key]) => (
                      <label
                        key={id}
                        className={`${FOCUS} inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-[6px] px-1 text-[16px] leading-6 text-farmer-ink`}
                      >
                        <input
                          type="radio"
                          className="h-5 w-5 shrink-0 accent-[#236349]"
                          name={`scheme-${scheme.id}-${question.key}`}
                          checked={answers[question.key] !== undefined && value === option}
                          onChange={() => onAnswer(question.key, option)}
                        />
                        <span className="[overflow-wrap:anywhere]">{tr(key)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {rule ? (
                  <div className="mt-1">
                    <Tag tone={rule.ok === true ? "positive" : rule.ok === false ? "danger" : "attention"}>
                      {tr(reasonStatusKey(rule))}
                    </Tag>
                  </div>
                ) : (
                  <p className="mt-1 text-[12px] leading-[18px] text-farmer-ink-soft">
                    {tr("scheme.combinedInput")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {derived.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
            {tr("scheme.derived")}
          </h3>
          <ul className="mt-1 divide-y divide-farmer-divider">
            {derived.map((rule) => (
              <li key={rule.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0 flex-1 text-[14px] leading-[22px] text-farmer-ink [overflow-wrap:anywhere]">
                  {reasonLabel(lang, scheme.id, rule, questions)}
                </span>
                <Tag tone={rule.ok === true ? "positive" : rule.ok === false ? "danger" : "attention"}>
                  {tr(reasonStatusKey(rule))}
                </Tag>
              </li>
            ))}
          </ul>
          <Note className="mt-1">{tr("scheme.derivedHint")}</Note>
        </div>
      )}

      {(partition?.facts.length ?? 0) > 0 && (
        <div className="mt-4">
          <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
            {tr("scheme.fieldFacts")}
          </h3>
          <ul className="mt-1 divide-y divide-farmer-divider">
            {partition?.facts.map((rule) => (
              <li key={rule.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0 flex-1 text-[14px] leading-[22px] text-farmer-ink [overflow-wrap:anywhere]">
                  {reasonLabel(lang, scheme.id, rule, questions)}
                </span>
                <Tag tone={rule.ok === true ? "positive" : rule.ok === false ? "danger" : "attention"}>
                  {tr(reasonStatusKey(rule))}
                </Tag>
              </li>
            ))}
          </ul>
          <Note className="mt-1">{tr("scheme.fieldFactsHint")}</Note>
        </div>
      )}

      <div className="mt-4">
        <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
          {tr("scheme.gates")}
        </h3>
        <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
          {tr("scheme.gatesHint")}
        </p>
        {partition && partition.gates.length > 0 ? (
          <ul className="mt-2 divide-y divide-farmer-divider">
            {partition.gates.map((rule) => (
              <li key={rule.key} className="py-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 text-[16px] leading-6 text-farmer-ink [overflow-wrap:anywhere]">
                    {reasonLabel(lang, scheme.id, rule, questions)}
                  </span>
                  <Tag tone={rule.ok === true ? "positive" : rule.ok === false ? "danger" : "attention"}>
                    {tr(reasonStatusKey(rule))}
                  </Tag>
                </div>
                <p className="mt-1 text-[12px] leading-[18px] text-farmer-ink-soft">
                  {tr("scheme.readOnlyFact")}
                </p>
                {rule.key === "stateGateUnverified" && (
                  <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
                    {schemeGateNote(scheme, lang)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Note className="mt-2">{tr("scheme.noGates")}</Note>
        )}
      </div>

      <div className="mt-4">
        <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
          {tr("scheme.documents")}
        </h3>
        <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
          {tr("scheme.documentsHint")}
        </p>
        {documents === null ? (
          <Note tone="attention" className="mt-2">
            {tr("scheme.documentsUnknown")}
          </Note>
        ) : (
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {documents.map((document) => (
              <li
                key={document}
                className="text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]"
              >
                {document}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4">
        <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
          {tr("scheme.window")}
        </h3>
        <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">
          {schemeWindowNote(scheme, lang)}
        </p>
        <dl className="mt-1">
          <ValueRow
            label={tr("scheme.deadline")}
            value={scheme.deadline ?? tr("scheme.noDeadline")}
          />
        </dl>
      </div>

      {notes.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[16px] font-semibold leading-6 text-farmer-ink">
            {tr("scheme.notes")}
          </h3>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {notes.map((note) => (
              <li
                key={note}
                className="text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]"
              >
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Note className="mt-4">{tr("scheme.disclaimer")}</Note>
      <div className="mt-3">
        <ActionButton onClick={onBack}>{tr("scheme.backToList")}</ActionButton>
      </div>
    </Section>
  );
}
