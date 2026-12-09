import { expect, it } from "vitest";
import { assessImageQuality } from "./quality";

const flat = (value: number, width = 5, height = 5) => new Uint8Array(width * height * 3).fill(value);

it("flat mid-gray has zero contrast and Laplacian variance, not a false good verdict", () => {
  const result = assessImageQuality(flat(128), 5, 5);
  expect(result.meanLuma).toBeCloseTo(128);
  expect(result.contrast).toBeCloseTo(0);
  expect(result.sharpness).toBeCloseTo(0);
  expect(result.verdict).toBe("low-contrast");
  expect(result.notes.length).toBeGreaterThan(0);
});
it("dark frames take dim priority and pixels remain unchanged", () => {
  const pixels = flat(12), original = pixels.slice();
  expect(assessImageQuality(pixels, 5, 5).verdict).toBe("dim");
  expect(pixels).toEqual(original);
});
it("a sharp black-white edge has high contrast and positive Laplacian variance", () => {
  const pixels = Uint8Array.from({ length: 7 * 7 * 3 }, (_, i) => Math.floor(i / 3) % 7 < 3 ? 0 : 255);
  const result = assessImageQuality(pixels, 7, 7);
  expect(result.contrast).toBeGreaterThan(100);
  expect(result.sharpness).toBeGreaterThan(1000);
  expect(result.verdict).toBe("good");
});
it("a smooth high-contrast ramp is blurry rather than low-contrast", () => {
  const pixels = Uint8Array.from({ length: 7 * 7 * 3 }, (_, i) => 20 + Math.floor(i / 3) % 7 * 30);
  const result = assessImageQuality(pixels, 7, 7);
  expect(result.sharpness).toBeCloseTo(0);
  expect(result.verdict).toBe("blurry");
});
it("single pixels have finite measurements and no invented edge sharpness", () => {
  const result = assessImageQuality(new Uint8Array([255, 0, 0]), 1, 1);
  expect(result.meanLuma).toBeCloseTo(54.213);
  expect(result.sharpness).toBe(0);
  expect(result.contrast).toBe(0);
});
it.each([[0, 1], [1.5, 1], [1, -1], [NaN, 1], [Infinity, 1], [20_000_001, 1]])("rejects invalid dimensions %s x %s", (w, h) => {
  expect(() => assessImageQuality(new Uint8Array(3), w, h)).toThrow();
});
it("rejects channel-length mismatch", () => {
  expect(() => assessImageQuality(new Uint8Array(4), 1, 1)).toThrow();
});
