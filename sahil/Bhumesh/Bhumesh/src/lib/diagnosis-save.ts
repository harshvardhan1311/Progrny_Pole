"use client";

import { useCallback, useRef, useState } from "react";
import { postJson } from "./useField";

export const PHOTO_PRIVACY = "Inference runs in-browser; a 320px thumbnail is sent to the gateway and saved for expert review; original image is not uploaded.";
export interface SaveJob {
  id: string;
  dataUrl: string | null;
  payload: Record<string, unknown>;
  imageRef?: string;
  saved: boolean;
}
export interface SaveState { uploaded: boolean; saved: boolean; busy: boolean; error: string | null }
const initial: SaveState = { uploaded: false, saved: false, busy: false, error: null };

/** Retries retain the same ID; diagnosis writes are idempotent at the gateway. */
export async function persistDiagnosis(job: SaveJob, changed: (state: SaveState) => void): Promise<void> {
  const update = (busy: boolean, error: string | null = null) => changed({ uploaded: Boolean(job.imageRef), saved: job.saved, busy, error });
  update(true);
  try {
    if (!job.imageRef) {
      if (!job.dataUrl) throw new Error("Thumbnail unavailable. Capture the photograph again.");
      const shot = await postJson<{ imageRef?: string }>("/api/shot", { id: job.id, dataUrl: job.dataUrl });
      if (!shot.imageRef) throw new Error("Gateway did not confirm thumbnail storage.");
      job.imageRef = shot.imageRef;
      update(true);
    }
    if (!job.saved) {
      const saved = await postJson<{ ok?: boolean }>("/api/diagnose", { ...job.payload, id: job.id, imageRef: job.imageRef });
      if (saved.ok !== true) throw new Error("Gateway did not confirm diagnosis storage.");
      job.saved = true;
    }
    update(false);
  } catch (error) {
    update(false, `${job.imageRef ? "Diagnosis save failed" : "Thumbnail upload failed"}: ${error instanceof Error ? error.message : "gateway unavailable"}. Retry saving; the inference result is retained.`);
  }
}

export function useDiagnosisSave() {
  const job = useRef<SaveJob | null>(null);
  const inFlight = useRef(false);
  const [state, setState] = useState<SaveState>(initial);
  const retry = useCallback(async () => {
    if (!job.current || inFlight.current) return;
    inFlight.current = true;
    try { await persistDiagnosis(job.current, setState); }
    finally { inFlight.current = false; }
  }, []);
  const save = useCallback(async (dataUrl: string | null, payload: Record<string, unknown>) => {
    if (inFlight.current) return;
    job.current = { id: `diag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, dataUrl, payload, saved: false };
    setState(initial);
    await retry();
  }, [retry]);
  const clear = useCallback(() => { if (!inFlight.current) { job.current = null; setState(initial); } }, []);
  return { state, save, retry, clear };
}

/** The original stays local; only this centre-cropped 320px JPEG is sent. */
export function thumbnailDataUrl(source: HTMLCanvasElement | HTMLImageElement): string | null {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!w || !h) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const side = Math.min(w, h);
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 320, 320);
  return canvas.toDataURL("image/jpeg", 0.72);
}
