import { describe, expect, it } from "vitest";
import {
  FRAME_SIZE,
  FLAG_STROBE,
  crc16Ccitt,
  decodeFrame,
  deterrenceFlags,
  encodeFrame,
  frameFields,
  frameToHex,
  hasFlag,
  parseHexFrame,
} from "./frame";
import { FLAG_DISEASE, FLAG_LOW_BATTERY, FLAG_SIREN, type Reading } from "./types";

function reading(overrides: Partial<Reading> = {}): Reading {
  return {
    nodeId: 1,
    seq: 4213,
    timestamp: 1_790_000_000_000,
    soil15: 42.08,
    soil45: 48.5,
    airTemp: 24.36,
    rh: 61.2,
    light: 18_400,
    soilTemp: 21.8,
    battery: 3.71,
    rssi: -97,
    snr: 8.2,
    diseaseClass: 1,
    confidence: 87,
    flags: FLAG_DISEASE | FLAG_LOW_BATTERY,
    ...overrides,
  };
}

describe("24-byte frame", () => {
  it("encodes exactly 24 bytes", () => {
    expect(encodeFrame(reading())).toHaveLength(FRAME_SIZE);
  });

  it("round-trips every field", () => {
    const bytes = encodeFrame(reading());
    const { reading: decoded, crcOk } = decodeFrame(bytes);
    expect(crcOk).toBe(true);
    expect(decoded.nodeId).toBe(1);
    expect(decoded.seq).toBe(4213);
    expect(decoded.soil15).toBeCloseTo(42.08, 2);
    expect(decoded.soil45).toBeCloseTo(48.5, 2);
    expect(decoded.airTemp).toBeCloseTo(24.36, 2);
    expect(decoded.rh).toBeCloseTo(61.2, 2);
    expect(decoded.light).toBe(18_400);
    expect(decoded.soilTemp).toBeCloseTo(21.8, 2);
    expect(decoded.battery).toBeCloseTo(3.71, 3);
    expect(decoded.diseaseClass).toBe(1);
    expect(decoded.confidence).toBe(87);
    expect(decoded.flags).toBe(FLAG_DISEASE | FLAG_LOW_BATTERY);
  });

  it("uses sentinels for sensors that are not fitted", () => {
    const bytes = encodeFrame(reading({ soil45: null, rh: null, soilTemp: null }));
    const { reading: decoded } = decodeFrame(bytes);
    expect(decoded.soil45).toBeNull();
    expect(decoded.rh).toBeNull();
    expect(decoded.soilTemp).toBeNull();
    expect(decoded.soil15).not.toBeNull();
  });

  it("detects a corrupted payload via CRC", () => {
    const bytes = encodeFrame(reading());
    bytes[8] = bytes[8] ^ 0xff;
    const { crcOk, crcExpected, crcFound } = decodeFrame(bytes);
    expect(crcOk).toBe(false);
    expect(crcExpected).not.toBe(crcFound);
  });

  it("rejects a wrong magic byte and a wrong length", () => {
    const bytes = encodeFrame(reading());
    bytes[0] = 0x00;
    expect(() => decodeFrame(bytes)).toThrow(/magic/);
    expect(() => decodeFrame(new Uint8Array(10))).toThrow(/length/);
  });

  it("produces stable CRC-16/CCITT-FALSE check values", () => {
    // The canonical check value for "123456789" is 0x29B1.
    const ascii = new TextEncoder().encode("123456789");
    expect(crc16Ccitt(ascii)).toBe(0x29b1);
  });

  it("parses hex back to the same bytes", () => {
    const bytes = encodeFrame(reading());
    const hex = frameToHex(bytes);
    expect(parseHexFrame(hex)).toEqual(bytes);
    expect(hex).toMatch(/^B7 01 01/);
  });

  it("exposes a field breakdown covering all 24 bytes", () => {
    const bytes = encodeFrame(reading());
    const fields = frameFields(bytes);
    const covered = fields.reduce((sum, f) => sum + f.length, 0);
    expect(covered).toBe(FRAME_SIZE);
    expect(fields[0].name).toBe("magic");
    expect(fields[fields.length - 1].name).toBe("CRC");
  });

  it("clamps out-of-range values instead of wrapping them", () => {
    const bytes = encodeFrame(reading({ soil15: 700, airTemp: -400 }));
    const { reading: decoded } = decodeFrame(bytes);
    expect(decoded.soil15).toBeCloseTo(655.34, 2);
    expect(decoded.airTemp).toBeCloseTo(-327.66, 2);
  });

  it("carries the emulated strobe flag beside the siren without growing the frame", () => {
    expect(FLAG_SIREN).toBe(1 << 4);
    expect(FLAG_STROBE).toBe(1 << 5);
    const flags = deterrenceFlags({ siren: true, strobe: true });
    expect(flags).toBe(FLAG_SIREN | FLAG_STROBE);

    const bytes = encodeFrame(reading({ flags }));
    expect(bytes).toHaveLength(FRAME_SIZE);
    const { reading: decoded, crcOk } = decodeFrame(bytes);
    expect(crcOk).toBe(true);
    expect(hasFlag(decoded.flags, FLAG_SIREN)).toBe(true);
    expect(hasFlag(decoded.flags, FLAG_STROBE)).toBe(true);
  });

  it("sets only the strobe bit when only the strobe output is on", () => {
    expect(deterrenceFlags({ siren: false, strobe: true })).toBe(FLAG_STROBE);
    expect(deterrenceFlags({ siren: false, strobe: false })).toBe(0);
  });
});
