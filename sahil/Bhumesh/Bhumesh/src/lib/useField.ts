"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BusEvent } from "@/lib/events";
import type { FieldSnapshot } from "@/lib/types";

export interface FieldState {
  snapshot: FieldSnapshot | null;
  connected: boolean;
  lastEvent: BusEvent | null;
  error: string | null;
  refresh: () => void;
}

/**
 * One subscription for the whole console. SSE is a change ticker, not the
 * source of truth: every tick schedules a snapshot fetch, debounced so a burst
 * of frames cannot flood the browser. A slow poll keeps the screen alive if the
 * event stream drops.
 */
export function useField(): FieldState {
  const [snapshot, setSnapshot] = useState<FieldSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<BusEvent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inflight = useRef(false);
  const queued = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async (): Promise<void> => {
    if (inflight.current) {
      queued.current = true;
      return;
    }
    inflight.current = true;
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error(`state ${res.status}`);
      const data = (await res.json()) as FieldSnapshot;
      if (mounted.current) {
        setSnapshot(data);
        setError(null);
      }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "state fetch failed");
    } finally {
      inflight.current = false;
      if (queued.current && mounted.current) {
        queued.current = false;
        void load();
      }
    }
  }, []);

  const schedule = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void load();
    }, 320);
  }, [load]);

  useEffect(() => {
    mounted.current = true;
    void load();

    const es = new EventSource("/api/stream");
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    const handler = (event: MessageEvent) => {
      try {
        setLastEvent(JSON.parse(event.data) as BusEvent);
      } catch {
        // ignore malformed frame
      }
      schedule();
    };

    for (const type of [
      "hello",
      "reading",
      "diagnosis",
      "command",
      "water",
      "log",
      "reset",
      "fault",
      "advice",
    ]) {
      es.addEventListener(type, handler as EventListener);
    }

    const poll = setInterval(() => void load(), 10_000);

    return () => {
      mounted.current = false;
      es.close();
      clearInterval(poll);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [load, schedule]);

  const refresh = useCallback(() => {
    void load();
  }, [load]);

  return { snapshot, connected, lastEvent, error, refresh };
}

export async function postJson<T = unknown>(
  path: string,
  body: unknown,
): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data;
}
