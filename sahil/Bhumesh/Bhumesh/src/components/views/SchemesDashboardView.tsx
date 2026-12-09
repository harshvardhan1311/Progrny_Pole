"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, FileCheck2, Landmark, RotateCw } from "lucide-react";
import type { FieldSnapshot } from "@/lib/types";
import type { SchemeAnswers, SchemeMatch } from "@/lib/schemes/types";
import { Badge, Button, Chip, Empty, Panel, cx } from "@/components/ui";
import { postOptions } from "@/components/farmer/safety";
import {
  FieldLane,
  anyMatchStale,
  failureText,
  localized,
  partitionReasons,
  questionForRule,
  readJson,
  reasonHint,
  reasonLabel,
  ruleForQuestionKey,
  schemeBenefit,
  schemeDocuments,
  schemeGateNote,
  schemeNotes,
  schemeWindowNote,
  snapshotIsStale,
  validSchemesGet,
  validSchemesPost,
  type RequestFailure,
  type SchemesGet,
} from "@/components/farmer/services";
import { fmtDateLong } from "@/components/farmer/model";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
  initialData?: SchemesGet;
  initialMatches?: SchemeMatch[];
}

function verdictText(verdict: SchemeMatch["verdict"]): string {
  if (verdict === "likely") return "Likely ready";
  if (verdict === "unlikely") return "Not ready";
  return "Check requirements";
}

function verdictBadgeKind(verdict: SchemeMatch["verdict"]): "ok" | "warn" | "danger" {
  if (verdict === "likely") return "ok";
  if (verdict === "unlikely") return "danger";
  return "warn";
}

function ruleBadge(ok: boolean | null): { label: string; kind: "ok" | "warn" | "danger" } {
  if (ok === true) return { label: "Met", kind: "ok" };
  if (ok === false) return { label: "Not met", kind: "danger" };
  return { label: "Unknown", kind: "warn" };
}

export function SchemesDashboardView({
  snapshot,
  selectedPlotId,
  onSelectPlot,
  initialData,
  initialMatches,
}: Props) {
  const activePlot =
    snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0] ?? null;
  const plotId = activePlot?.id ?? "plot-a";

  const [data, setData] = useState<SchemesGet | null>(initialData ?? null);
  const [matches, setMatches] = useState<SchemeMatch[] | null>(initialMatches ?? null);
  const [selectedSchemeId, setSelectedSchemeId] = useState<string>(
    initialData?.schemes[0]?.id ?? "pmkisan",
  );
  const [answersByPlot, setAnswersByPlot] = useState<Record<string, SchemeAnswers>>({});
  const [failure, setFailure] = useState<RequestFailure | null>(null);
  const [checking, setChecking] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const readsRef = useRef(new FieldLane());
  const checksRef = useRef(new FieldLane());
  const currentAnswers = answersByPlot[plotId] ?? {};
  const answersRef = useRef(currentAnswers);
  answersRef.current = currentAnswers;

  const checkReadiness = useCallback(async (fieldId: string, nextAnswers: SchemeAnswers) => {
    const token = checksRef.current.begin(fieldId);
    setChecking(true);
    const result = await readJson<unknown>(
      "/api/schemes",
      postOptions({ plotId: fieldId, answers: nextAnswers }),
      token.signal,
    );
    if (!checksRef.current.current(token, fieldId)) return;
    setChecking(false);
    if (!result.ok) {
      setMatches(null);
      if (result.failure !== "aborted") setFailure(result.failure);
      return;
    }
    if (!validSchemesPost(result.data)) {
      setMatches(null);
      setFailure("invalid-json");
      return;
    }
    setFailure(null);
    setMatches(result.data.matches);
  }, []);

  useEffect(() => {
    if (initialData) return;
    const token = readsRef.current.begin(plotId);
    setMatches(null);
    setFailure(null);
    void (async () => {
      const result = await readJson<unknown>("/api/schemes", {}, token.signal);
      if (!readsRef.current.current(token, plotId)) return;
      if (!result.ok) {
        if (result.failure !== "aborted") setFailure(result.failure);
        return;
      }
      const payload = result.data;
      if (!validSchemesGet(payload)) {
        setFailure("invalid-json");
        return;
      }
      setData(payload);
      setSelectedSchemeId((prev) =>
        payload.schemes.some((s) => s.id === prev) ? prev : (payload.schemes[0]?.id ?? ""),
      );
      void checkReadiness(plotId, answersRef.current);
    })();
    return () => {
      readsRef.current.cancel();
      checksRef.current.cancel();
    };
  }, [plotId, reloadKey, checkReadiness, initialData]);

  const setTriStateAnswer = (key: string, value: boolean | null) => {
    const next = { ...answersRef.current, [key]: value };
    answersRef.current = next;
    setAnswersByPlot((prev) => ({ ...prev, [plotId]: next }));
    void checkReadiness(plotId, next);
  };

  const selectedScheme =
    data?.schemes.find((s) => s.id === selectedSchemeId) ?? data?.schemes[0] ?? null;
  const selectedMatch =
    matches?.find((m) => m.schemeId === selectedScheme?.id) ?? null;
  const schemeQuestions =
    data?.questions.filter((q) => q.schemeId === selectedScheme?.id) ?? [];
  const todayIso = new Date(snapshot.now).toISOString().slice(0, 10);
  const stale =
    (data ? snapshotIsStale(data.snapshotDate, todayIso) : false) ||
    anyMatchStale(matches ?? []);

  const partition = selectedMatch ? partitionReasons(selectedMatch) : null;
  const derivedRules = (partition?.answers ?? []).filter(
    (rule) => selectedScheme && questionForRule(selectedScheme.id, rule.key, schemeQuestions) === null,
  );
  const documents = selectedScheme ? schemeDocuments(selectedScheme, "en") : null;
  const notes = selectedScheme ? schemeNotes(selectedScheme, "en") : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4df] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-soft text-[#0369a1]">
            <Landmark size={18} />
          </div>
          <div>
            <h1 className="text-[16px] font-semibold leading-tight text-ink">
              Scheme Readiness Evaluator
            </h1>
            <p className="text-[12px] text-ink-soft">
              Verified rule checklists per plot using handbook sources
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge kind="emulated">Readiness, not entitlement</Badge>
          {stale && <Badge kind="warn">Snapshot over 180 days</Badge>}
          {snapshot.plots.length > 0 && (
            <select
              aria-label="Select plot for schemes"
              value={plotId}
              onChange={(e) => onSelectPlot?.(e.target.value)}
              className="rounded-lg border border-[#ced9d2] bg-paper-2 px-2.5 py-1.5 text-[12px] font-medium text-ink"
            >
              {snapshot.plots.map((plot) => (
                <option key={plot.id} value={plot.id}>
                  {plot.name.split(" · ")[0]} ({plot.crop})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {failure && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rust/30 bg-rust-soft px-3.5 py-2 text-[12.5px] text-rust">
          <span>{failureText("en", failure)}</span>
          <Button size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      {!data ? (
        <Panel title={failure ? "Unable to load scheme catalog" : "Loading scheme catalog"}>
          <Empty>{failure ? failureText("en", failure) : "Fetching scheme rules and plot facts…"}</Empty>
        </Panel>
      ) : (
        <div className="grid gap-3 xl:grid-cols-[0.88fr_1.35fr]">
          <div className="flex flex-col gap-3">
            <Panel
              title="Available programmes"
              subtitle={`Snapshot ${fmtDateLong("en", data.snapshotDate)}`}
              badge={checking ? <Chip tone="sky">Checking…</Chip> : <Chip tone="neutral">{data.schemes.length}</Chip>}
            >
              <div className="space-y-2">
                {data.schemes.map((scheme) => {
                  const match = matches?.find((m) => m.schemeId === scheme.id) ?? null;
                  const active = scheme.id === selectedScheme?.id;
                  return (
                    <button
                      key={scheme.id}
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setSelectedSchemeId(scheme.id)}
                      className={cx(
                        "w-full rounded-xl border p-3 text-left transition",
                        active
                          ? "border-green-700 bg-green-50/80 shadow-xs"
                          : "border-[#e3eae6] bg-paper/50 hover:border-[#b7cac0] hover:bg-white",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-ink">{scheme.name}</span>
                        {match ? (
                          <Badge kind={verdictBadgeKind(match.verdict)}>
                            {verdictText(match.verdict)}
                          </Badge>
                        ) : (
                          <Badge kind="neutral">Pending</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] leading-snug text-ink-soft">
                        {localized("en", scheme.summary)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-ink-faint">
                        <span>{scheme.authority}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </Panel>

            {data.gaps.length > 0 && (
              <Panel title="Source verification gaps" dense>
                <ul className="list-disc space-y-1 pl-4 text-[12px] text-ink-soft">
                  {data.gaps.map((gap) => (
                    <li key={gap}>{gap}</li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {selectedScheme && (
              <Panel
                title={selectedScheme.name}
                subtitle={`${selectedScheme.authority} · ${schemeWindowNote(selectedScheme, "en")}`}
                badge={
                  selectedMatch ? (
                    <Badge kind={verdictBadgeKind(selectedMatch.verdict)}>
                      {verdictText(selectedMatch.verdict)}
                    </Badge>
                  ) : undefined
                }
                actions={
                  <a
                    href={selectedScheme.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#ced9d2] bg-white px-2.5 py-1 text-[12px] font-medium text-green-800 hover:bg-paper-2"
                  >
                    Official site
                    <ExternalLink size={12} />
                  </a>
                }
              >
                <p className="text-[13px] leading-relaxed text-ink">
                  {schemeBenefit(selectedScheme, "en")}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Chip tone={selectedScheme.stateGate === "verified" ? "green" : "amber"}>
                    State gate: {selectedScheme.stateGate}
                  </Chip>
                  <Chip tone="neutral">Source: {selectedScheme.verified}</Chip>
                </div>
                {schemeGateNote(selectedScheme, "en") && (
                  <p className="mt-1.5 text-[12px] text-ink-soft">
                    {schemeGateNote(selectedScheme, "en")}
                  </p>
                )}

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-[13.5px] font-semibold text-ink">
                      Readiness questions (tri-state)
                    </h3>
                    <Button
                      size="sm"
                      tone="ghost"
                      onClick={() => void checkReadiness(plotId, answersRef.current)}
                    >
                      <RotateCw size={12} />
                      Re-check
                    </Button>
                  </div>

                  {schemeQuestions.length === 0 ? (
                    <Empty>No farmer self-check questions defined for this programme.</Empty>
                  ) : (
                    <ul className="space-y-3">
                      {schemeQuestions.map((q) => {
                        const hasAnswer = Object.prototype.hasOwnProperty.call(currentAnswers, q.key);
                        const value = currentAnswers[q.key];
                        const rule = ruleForQuestionKey(
                          selectedScheme.id,
                          q.key,
                          partition?.answers ?? [],
                        );
                        const hint = q.hint ? localized("en", q.hint) : null;
                        return (
                          <li
                            key={q.key}
                            className="rounded-xl border border-[#e3eae6] bg-paper/50 p-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <span className="flex-1 text-[12.5px] font-medium text-ink">
                                {localized("en", q.label)}
                              </span>
                              {rule && (
                                <Badge kind={ruleBadge(rule.ok).kind}>
                                  {ruleBadge(rule.ok).label}
                                </Badge>
                              )}
                            </div>
                            {hint && (
                              <p className="mt-1 text-[11.5px] text-ink-soft">{hint}</p>
                            )}
                            <div
                              className="mt-2.5 flex flex-wrap gap-1.5"
                              role="group"
                              aria-label={localized("en", q.label)}
                            >
                              {([
                                ["Yes", true],
                                ["No", false],
                                ["Unknown", null],
                              ] as const).map(([label, option]) => {
                                const pressed = hasAnswer && value === option;
                                return (
                                  <button
                                    key={label}
                                    type="button"
                                    aria-pressed={pressed}
                                    onClick={() => setTriStateAnswer(q.key, option)}
                                    className={cx(
                                      "rounded-lg border px-3 py-1 text-[12px] font-medium transition",
                                      pressed
                                        ? "border-green-800 bg-green-800 text-white"
                                        : "border-[#ced9d2] bg-white text-ink hover:bg-paper-2",
                                    )}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {(partition?.facts.length ?? 0) > 0 && (
                  <div className="mt-4 border-t border-[#e3eae6] pt-3">
                    <h3 className="mb-2 text-[13px] font-semibold text-ink">Field facts</h3>
                    <ul className="space-y-1.5">
                      {partition!.facts.map((rule) => (
                        <li
                          key={rule.key}
                          className="flex items-center justify-between gap-2 rounded-lg bg-paper-2/70 px-3 py-1.5 text-[12px]"
                        >
                          <span className="text-ink-soft">
                            {reasonLabel("en", selectedScheme.id, rule, schemeQuestions)}
                          </span>
                          <Badge kind={ruleBadge(rule.ok).kind}>{ruleBadge(rule.ok).label}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(derivedRules.length > 0 || (partition?.gates.length ?? 0) > 0) && (
                  <div className="mt-4 border-t border-[#e3eae6] pt-3">
                    <h3 className="mb-2 text-[13px] font-semibold text-ink">
                      Dataset gates & derived checks
                    </h3>
                    <ul className="space-y-1.5">
                      {[...(partition?.gates ?? []), ...derivedRules].map((rule) => (
                        <li
                          key={rule.key}
                          className="flex items-center justify-between gap-2 rounded-lg bg-paper-2/70 px-3 py-1.5 text-[12px]"
                        >
                          <span className="text-ink-soft">
                            {reasonHint("en", selectedScheme.id, rule, schemeQuestions) ??
                              reasonLabel("en", selectedScheme.id, rule, schemeQuestions)}
                          </span>
                          <Badge kind={ruleBadge(rule.ok).kind}>{ruleBadge(rule.ok).label}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {documents && documents.length > 0 && (
                  <div className="mt-4 border-t border-[#e3eae6] pt-3">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      <FileCheck2 size={14} className="text-green-700" />
                      Documents required on official portal
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-[12px] text-ink-soft">
                      {documents.map((doc) => (
                        <li key={doc}>{doc}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {notes.length > 0 && (
                  <p className="mt-3 text-[11.5px] text-ink-faint">{notes.join(" ")}</p>
                )}
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
