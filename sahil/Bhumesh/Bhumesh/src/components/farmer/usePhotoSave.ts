"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { persistDiagnosis, type SaveJob, type SaveState } from "@/lib/diagnosis-save";
import { RequestLane } from "./safety";

const INITIAL: SaveState = { uploaded: false, saved: false, busy: false, error: null };

/** Detached writes may finish for the original field; never rebind a job to another photo/field. */
export function usePhotoSave() {
  const job = useRef<SaveJob | null>(null);
  const lane = useRef(new RequestLane());
  const inFlight = useRef(new Set<string>());
  const [state, setState] = useState<SaveState>(INITIAL);
  const retry = useCallback(async () => {
    const captured = job.current;
    if (!captured || inFlight.current.has(captured.id)) return;
    const token = lane.current.begin();
    inFlight.current.add(captured.id);
    try {
      await persistDiagnosis(captured, next => {
        if (lane.current.current(token) && job.current === captured) setState(next);
      });
    } finally {
      inFlight.current.delete(captured.id);
    }
  }, []);
  const clear = useCallback(() => {
    lane.current.cancel();
    job.current = null;
    setState(INITIAL);
  }, []);
  const save = useCallback(async (dataUrl: string | null, payload: Record<string, unknown>) => {
    lane.current.cancel();
    job.current = { id: `diag-${crypto.randomUUID()}`, dataUrl, payload: { ...payload }, saved: false };
    setState(INITIAL);
    await retry();
  }, [retry]);
  useEffect(() => () => { lane.current.cancel(); job.current = null; }, []);
  return { state, save, retry, clear };
}
