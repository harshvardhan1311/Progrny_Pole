"use client";

import { useField } from "@/lib/useField";
import { ExpertDesk } from "@/components/ExpertDesk";
import { Button } from "@/components/ui";

export default function ExpertPage() {
  const { snapshot, error, refresh } = useField();

  if (!snapshot) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6 text-center">
        <div>
          <div className="font-display text-xl text-green-900">Expert desk</div>
          <p className="mt-1 text-[12px] text-ink-soft">{error ?? "Loading the queue…"}</p>
          <div className="mt-3 flex justify-center">
            <Button onClick={refresh}>Retry</Button>
          </div>
        </div>
      </main>
    );
  }

  return <ExpertDesk snapshot={snapshot} onRefresh={refresh} />;
}
