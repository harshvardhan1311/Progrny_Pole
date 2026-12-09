import { expect, it } from "vitest";
import { resizeRgb } from "./preprocess";
it.each([
  [5, 3, 2, [10, 11, 12, 14, 15, 16, 28, 29, 30, 32, 33, 34]],
  [4, 4, 3, [5, 6, 7, 9, 10, 11, 12, 13, 14, 19, 20, 21, 23, 24, 25, 26, 27, 28, 33, 34, 35, 37, 38, 39, 40, 41, 42]],
  [2, 3, 3, [0, 1, 2, 2, 3, 4, 3, 4, 5, 3, 4, 5, 5, 6, 7, 6, 7, 8, 6, 7, 8, 8, 9, 10, 9, 10, 11]],
] as const)("matches PIL bilinear RGB for %ix%i to %i", (w, h, size, expected) => {
  const rgb = Uint8Array.from({ length: w * h * 3 }, (_, i) => i);
  expect(Array.from(resizeRgb(rgb, w, h, size))).toEqual(expected);
});
it("integer-centre crop identity and clipped boundary channels are exact", () => {
  const rgb = Uint8Array.from({ length: 4 * 3 * 3 }, (_, i) => i % 2 ? 255 : 0);
  const result = resizeRgb(rgb, 4, 3, 3);
  expect([...result]).toEqual([...rgb.slice(0, 9), ...rgb.slice(12, 21), ...rgb.slice(24, 33)]);
  expect([...resizeRgb(new Uint8Array([0, 128, 255]), 1, 1, 3)]).toEqual(Array(9).fill([0, 128, 255]).flat());
});
it("rejects invalid dimensions, channel counts and allocation limits", () => {
  expect(() => resizeRgb(new Uint8Array(3), 0, 1, 224)).toThrow();
  expect(() => resizeRgb(new Uint8Array(4), 1, 1, 224)).toThrow();
  expect(() => resizeRgb(new Uint8Array(3), 1, 1, 2048)).toThrow();
});
