import { describe, expect, it } from "vitest";
import { fmtConf } from "./format";

describe("fmtConf", () => {
  it.each([null, undefined, NaN, Infinity, -Infinity])("renders unavailable confidence %s as a dash", (value) => {
    expect(fmtConf(value)).toBe("—");
  });

  it.each([
    [0, "0.0%"],
    [0.4824, "48.2%"],
    [0.6, "60.0%"],
    [0.7898, "79.0%"],
    [0.99949, "99.9%"],
    [0.9995, ">99.9%"],
    [0.99998, ">99.9%"],
    [1, ">99.9%"],
  ])("formats %s without rounding near-certainty to 100%%", (value, expected) => {
    expect(fmtConf(value)).toBe(expected);
  });
});
