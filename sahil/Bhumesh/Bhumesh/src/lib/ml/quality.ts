export interface ImageQuality {
  meanLuma: number;
  contrast: number;
  sharpness: number;
  verdict: "good" | "dim" | "blurry" | "low-contrast";
  notes: string[];
}

/** Measurement-only heuristics on decoded RGB, not a learned quality classifier.
 * Luma = Rec.709 weighted bytes (no gamma linearisation), range 0..255.
 * Contrast = population luma standard deviation; sharpness = population variance
 * of the four-neighbour Laplacian on interior pixels (byte-luma squared).
 * Flags: mean < 45, contrast < 18, Laplacian variance < 80, in that priority.
 * Thresholds are unvalidated capture hints, resolution/texture-dependent; neither
 * passing nor failing establishes diagnostic suitability. No resampling is done.
 */
export function assessImageQuality(rgb: Uint8Array, width: number, height: number): ImageQuality {
  if (![width, height].every((n) => Number.isSafeInteger(n) && n > 0) || width * height > 20_000_000 || rgb.length !== width * height * 3) {
    throw new Error("Invalid or oversized RGB image");
  }
  const n = width * height, luma = new Float64Array(n);
  let mean = 0, m2 = 0;
  for (let i = 0; i < n; i++) {
    const value = 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];
    luma[i] = value;
    const delta = value - mean;
    mean += delta / (i + 1);
    m2 += delta * (value - mean);
  }
  let lapMean = 0, lapM2 = 0, count = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const value = luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width] - 4 * luma[i];
    const delta = value - lapMean;
    lapMean += delta / ++count;
    lapM2 += delta * (value - lapMean);
  }
  const contrast = Math.sqrt(Math.max(0, m2 / n)), sharpness = count ? Math.max(0, lapM2 / count) : 0;
  const notes: string[] = [];
  if (mean < 45) notes.push("Low brightness: try brighter, even lighting.");
  if (contrast < 18) notes.push("Low contrast: check exposure and place the leaf against a contrasting background.");
  if (sharpness < 80) notes.push("Few sharp edges: hold steady and check focus; smooth surfaces can also trigger this hint.");
  if (!count) notes.push("Too few pixels for an interior sharpness measurement.");
  const verdict = mean < 45 ? "dim" : contrast < 18 ? "low-contrast" : sharpness < 80 ? "blurry" : "good";
  return { meanLuma: mean, contrast, sharpness, verdict, notes };
}
