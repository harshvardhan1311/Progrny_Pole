"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Diagnosis, FieldSnapshot } from "@/lib/types";
import { DISEASE_CLASSES } from "@/lib/types";
import { postJson } from "@/lib/useField";
import { Badge, Button, Chip, Empty, Panel, cx } from "@/components/ui";
import { fmtConf, fmtNum, fmtTime, relative } from "@/lib/format";

interface Props {
  snapshot: FieldSnapshot;
  onRefresh?: () => void;
  compact?: boolean;
}

export function ExpertQueueSection({ snapshot, onRefresh, compact }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const queue = useMemo(
    () => snapshot.diagnoses.filter((d) => d.abstained && !d.expertVerdict),
    [snapshot.diagnoses],
  );
  const resolved = useMemo(
    () => snapshot.diagnoses.filter((d) => d.expertVerdict).slice(0, 8),
    [snapshot.diagnoses],
  );
  const confident = useMemo(
    () => snapshot.diagnoses.filter((d) => !d.abstained && !d.expertVerdict).slice(0, 6),
    [snapshot.diagnoses],
  );

  const submitVerdict = async (diagnosis: Diagnosis, classCode: number, verdict?: string) => {
    setBusyId(diagnosis.id);
    setError(null);
    try {
      await postJson("/api/expert", {
        id: diagnosis.id,
        classCode,
        verdict,
        note: (notes[diagnosis.id] ?? "").trim() || undefined,
      });
      setNotes((prev) => ({ ...prev, [diagnosis.id]: "" }));
      onRefresh?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the verdict");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="rounded-lg border border-rust/30 bg-rust-soft px-3.5 py-2 text-[12px] text-rust">
          {error}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-3">
          {queue.length === 0 ? (
            <Panel
              title="Escalation queue"
              subtitle="Cases the leaf model declined to answer"
              badge={<Chip tone="green">0 waiting</Chip>}
              dense={compact}
            >
              <Empty>
                No abstentions waiting for human review. Submit a low-confidence capture or visit{" "}
                <Link href="/demo" className="font-medium text-green-800 underline">
                  the presenter page
                </Link>{" "}
                to test abstention.
              </Empty>
            </Panel>
          ) : (
            <>
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[13px] font-semibold text-ink">Escalation queue</span>
                <Chip tone="rust">{queue.length} waiting</Chip>
              </div>
              {queue.map((d) => {
                const plot = snapshot.plots.find((p) => p.id === d.plotId);
                const selectedClass = choice[d.id] ?? (d.classCode === 255 ? 6 : d.classCode);
                return (
                  <Panel
                    key={d.id}
                    title={`${plot?.name.split(" · ")[0] ?? d.plotId} · ${plot?.farmer ?? "—"}`}
                    subtitle={`${fmtTime(d.timestamp)} · ${relative(d.timestamp, snapshot.now)} · model abstained`}
                    badge={<Badge kind="warn">needs a human</Badge>}
                    dense={compact}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <div className="shrink-0">
                        {d.imageRef ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={d.imageRef}
                            alt="leaf submitted for diagnosis"
                            className="h-[124px] w-[124px] rounded-lg border border-[#dce4df] object-cover"
                          />
                        ) : (
                          <div className="flex h-[124px] w-[124px] items-center justify-center rounded-lg border border-dashed border-[#ced9d2] bg-paper text-center text-[11px] text-ink-faint">
                            No photograph attached
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="space-y-1.5">
                          {d.top3.length === 0 && (
                            <div className="text-[11.5px] text-ink-faint">
                              Model returned no ranking.
                            </div>
                          )}
                          {d.top3.map((entry, idx) => (
                            <div
                              key={`${entry.classCode ?? "x"}-${idx}`}
                              className="flex items-center gap-2"
                            >
                              <span className="w-[124px] shrink-0 truncate text-[11.5px] text-ink-soft">
                                {entry.label}
                              </span>
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                                <div
                                  className="h-full rounded-full bg-green-700"
                                  style={{ width: `${entry.p * 100}%` }}
                                />
                              </div>
                              <span className="tabular w-11 text-right text-[11px] text-ink-faint">
                                {fmtConf(entry.p)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Chip tone="neutral">confidence {fmtConf(d.confidence)}</Chip>
                          <Chip tone={d.oodScore > 0.3 ? "rust" : "neutral"}>
                            OOD {fmtNum(d.oodScore, 2)}
                          </Chip>
                          <Chip tone="neutral">{d.latencyMs ?? "—"} ms</Chip>
                          <Chip tone="neutral">{d.source}</Chip>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label="Choose verified diagnosis class"
                            value={selectedClass}
                            onChange={(e) =>
                              setChoice((prev) => ({ ...prev, [d.id]: Number(e.target.value) }))
                            }
                            className="rounded-lg border border-[#ced9d2] bg-white px-2 py-1 text-[12px] text-ink"
                          >
                            {DISEASE_CLASSES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <Button
                            size="sm"
                            tone="primary"
                            disabled={busyId !== null}
                            onClick={() => void submitVerdict(d, selectedClass)}
                          >
                            {busyId === d.id ? "Saving…" : "Record verdict"}
                          </Button>
                          {d.classCode !== 255 && (
                            <Button
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() =>
                                void submitVerdict(d, d.classCode, `confirmed: ${d.className}`)
                              }
                            >
                              Confirm model
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>

                    <input
                      value={notes[d.id] ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                      placeholder="Note for the farmer record (optional)"
                      className="mt-2.5 w-full rounded-lg border border-[#dce4df] bg-paper/70 px-2.5 py-1.5 text-[12px] text-ink placeholder:text-ink-faint"
                    />
                  </Panel>
                );
              })}
            </>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Panel
            title="Answered"
            subtitle="Saved to field identity"
            badge={<Chip tone="neutral">{resolved.length}</Chip>}
            dense
          >
            {resolved.length === 0 ? (
              <Empty>No expert verdicts recorded yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {resolved.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-start gap-2.5 border-b border-[#e3eae6] pb-2 last:border-0"
                  >
                    {d.imageRef ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.imageRef}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <span className="h-9 w-9 shrink-0 rounded-md bg-paper-2" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-medium text-ink">
                        {d.expertVerdict}
                      </div>
                      <div className="text-[11px] text-ink-faint">
                        {d.plotId} · {fmtTime(d.timestamp)}
                        {d.expertNote ? ` · ${d.expertNote}` : ""}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Confident model answers" subtitle="Recent passes above accept floor" dense>
            {confident.length === 0 ? (
              <Empty>No confident diagnoses recorded.</Empty>
            ) : (
              <ul className="space-y-1.5">
                {confident.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between gap-2 border-b border-[#e3eae6] py-1 last:border-0"
                  >
                    <span className="truncate text-[12px] text-ink">{d.className}</span>
                    <span
                      className={cx(
                        "tabular shrink-0 text-[11.5px] font-medium",
                        d.confidence > 0.8 ? "text-green-800" : "text-ink-faint",
                      )}
                    >
                      {fmtConf(d.confidence)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
