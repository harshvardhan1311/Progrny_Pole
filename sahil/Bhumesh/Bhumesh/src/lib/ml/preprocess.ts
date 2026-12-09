/** Pillow-compatible RGB centre-crop + bilinear sampler, on already-decoded pixels.
 * Native JPEG decoders can still differ; this is not a universal decoder parity claim.
 */
export function resizeRgb(pixels: Uint8Array, width: number, height: number, size: number): Uint8Array {
  if (![width, height, size].every((n) => Number.isInteger(n) && n > 0) || width * height > 20_000_000 || size > 1024 || pixels.length !== width * height * 3) throw new Error("Invalid or oversized RGB image");
  const side = Math.min(width, height), left = Math.floor((width - side) / 2), top = Math.floor((height - side) / 2);
  const output = new Uint8Array(size * size * 3);
  if (side === size) {
    for (let y = 0; y < side; y++) output.set(pixels.subarray(((y + top) * width + left) * 3, ((y + top) * width + left + side) * 3), y * size * 3);
    return output;
  }
  const Q = 4194304, scale = side / size, support = Math.max(1, scale);
  const coeff = Array.from({ length: size }, (_, x) => {
    const center = (x + 0.5) * scale;
    const lo = Math.max(0, Math.trunc(center - support + 0.5)), hi = Math.min(side, Math.trunc(center + support + 0.5));
    const weights = Array.from({ length: hi - lo }, (_, j) => Math.max(0, 1 - Math.abs((lo + j - center + 0.5) / support)));
    const sum = weights.reduce((a, b) => a + b, 0);
    return { lo, weights: weights.map((w) => Math.floor(w / sum * Q + 0.5)) };
  });
  const tmp = new Uint8Array(side * size * 3);
  const byte = (v: number) => Math.min(255, Math.max(0, Math.floor(v / Q)));
  for (let y = 0; y < side; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
    const { lo, weights } = coeff[x]; let v = Q / 2;
    for (let j = 0; j < weights.length; j++) v += pixels[((y + top) * width + left + lo + j) * 3 + c] * weights[j];
    tmp[(y * size + x) * 3 + c] = byte(v);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
    const { lo, weights } = coeff[y]; let v = Q / 2;
    for (let j = 0; j < weights.length; j++) v += tmp[((lo + j) * size + x) * 3 + c] * weights[j];
    output[(y * size + x) * 3 + c] = byte(v);
  }
  return output;
}
