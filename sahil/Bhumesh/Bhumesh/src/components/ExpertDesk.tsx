"use client";

import Link from "next/link";
import type { FieldSnapshot } from "@/lib/types";
import { Chip } from "@/components/ui";
import { ExpertQueueSection } from "@/components/views/ExpertQueueSection";

interface Props {
  snapshot: FieldSnapshot;
  onRefresh: () => void;
}

export function ExpertDesk({ snapshot, onRefresh }: Props) {
  const waitingCount = snapshot.diagnoses.filter((d) => d.abstained && !d.expertVerdict).length;
  const resolvedCount = snapshot.diagnoses.filter((d) => d.expertVerdict).length;

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-4">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce4df] bg-white px-4 py-3 shadow-xs">
        <div>
          <h1 className="text-[20px] font-semibold leading-tight text-ink">
            Expert Escalation Desk
          </h1>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Cases where the on-device leaf model abstained await agronomist review here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Chip tone={waitingCount ? "rust" : "green"}>{waitingCount} waiting</Chip>
          <Chip tone="neutral">{resolvedCount} answered</Chip>
          <Link
            href="/"
            className="rounded-lg border border-[#ced9d2] bg-paper-2 px-3 py-1.5 text-[12px] font-medium text-ink transition hover:bg-white"
          >
            Dashboard
          </Link>
        </div>
      </header>

      <ExpertQueueSection snapshot={snapshot} onRefresh={onRefresh} />
    </div>
  );
}
