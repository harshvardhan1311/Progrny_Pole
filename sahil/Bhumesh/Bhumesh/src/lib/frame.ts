/**
 * BHUMESH 24-byte pole frame.
 *
 * This is the compact packet that leaves a pole over the low-power radio.
 * It is deliberately small: a photograph never travels over LoRa, and the
 * disease answer is one class byte plus one confidence byte.
 *
 * Layout (little-endian):
 *   0  magic         u8   0xB7
 *   1  version       u8   0x01
 *   2  nodeId        u8
 *   3  seq           u16
 *   5  flags         u8
 *   6  soil15        u16  0.01 %
 *   8  soil45        u16  0.01 %
 *  10  airTemp       i16  0.01 °C
 *  12  rh            u16  0.01 %
 *  14  light         u16  lux
 *  16  soilTemp      i16  0.01 °C
 *  18  battery       u16  mV
 *  20  diseaseClass  u8
 *  21  confidence    u8   0–100
 *  22  crc16         u16  CRC-16/CCITT-FALSE over bytes 0–21
 */

import {
  FLAG_ABSTAIN,
  FLAG_DISEASE,
  FLAG_LOW_BATTERY,
  FLAG_SIREN,
  FLAG_STROBE,
  FLAG_VALVE_OPEN,
  type Reading,
} from "./types";

export const FRAME_MAGIC = 0xb7;
export const FRAME_VERSION = 0x01;
export const FRAME_SIZE = 24;
export const U16_SENTINEL = 0xffff;
export const I16_SENTINEL = 0x7fff;

export function crc16Ccitt(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffff;
  for (let i = start; i < end; i++) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function putU16(view: DataView, offset: number, value: number | null): void {
  if (value === null || !Number.isFinite(value)) {
    view.setUint16(offset, U16_SENTINEL, true);
    return;
  }
  view.setUint16(offset, clamp(Math.round(value), 0, 0xfffe), true);
}

function putI16(view: DataView, offset: number, value: number | null): void {
  if (value === null || !Number.isFinite(value)) {
    view.setInt16(offset, I16_SENTINEL, true);
    return;
  }
  view.setInt16(offset, clamp(Math.round(value), -32766, 32766), true);
}

function getU16(view: DataView, offset: number): number | null {
  const raw = view.getUint16(offset, true);
  return raw === U16_SENTINEL ? null : raw;
}

function getI16(view: DataView, offset: number): number | null {
  const raw = view.getInt16(offset, true);
  return raw === I16_SENTINEL ? null : raw;
}

export function encodeFrame(reading: Reading): Uint8Array {
  const buffer = new ArrayBuffer(FRAME_SIZE);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  bytes[0] = FRAME_MAGIC;
  bytes[1] = FRAME_VERSION;
  bytes[2] = clamp(Math.round(reading.nodeId), 0, 255);
  view.setUint16(3, reading.seq & 0xffff, true);
  bytes[5] = reading.flags & 0xff;

  putU16(view, 6, reading.soil15 === null ? null : reading.soil15 * 100);
  putU16(view, 8, reading.soil45 === null ? null : reading.soil45 * 100);
  putI16(view, 10, reading.airTemp === null ? null : reading.airTemp * 100);
  putU16(view, 12, reading.rh === null ? null : reading.rh * 100);
  putU16(view, 14, reading.light);
  putI16(view, 16, reading.soilTemp === null ? null : reading.soilTemp * 100);
  putU16(view, 18, reading.battery === null ? null : reading.battery * 1000);

  bytes[20] = clamp(Math.round(reading.diseaseClass), 0, 255);
  bytes[21] = clamp(Math.round(reading.confidence), 0, 100);

  const crc = crc16Ccitt(bytes, 0, 22);
  view.setUint16(22, crc, true);
  return bytes;
}

export interface DecodedFrame {
  reading: Reading;
  crcOk: boolean;
  crcExpected: number;
  crcFound: number;
}

export interface DecodeOptions {
  timestamp?: number;
  /** Radio metadata supplied by the gateway, not carried in the frame. */
  rssiDbm?: number;
  snrDb?: number;
  hopCount?: number;
  sf?: number;
  airtimeMs?: number;
}

export function decodeFrame(
  input: Uint8Array | ArrayBuffer,
  options: DecodeOptions = {},
): DecodedFrame {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length !== FRAME_SIZE) {
    throw new Error(`Invalid frame length: ${bytes.length}, expected ${FRAME_SIZE}`);
  }
  if (bytes[0] !== FRAME_MAGIC) {
    throw new Error(`Invalid frame magic: 0x${bytes[0].toString(16)}`);
  }
  if (bytes[1] !== FRAME_VERSION) {
    throw new Error(`Unsupported frame version: ${bytes[1]}`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const crcExpected = crc16Ccitt(bytes, 0, 22);
  const crcFound = view.getUint16(22, true);

  const reading: Reading = {
    nodeId: bytes[2],
    seq: view.getUint16(3, true),
    timestamp: options.timestamp ?? Date.now(),
    soil15: scale(getU16(view, 6), 0.01),
    soil45: scale(getU16(view, 8), 0.01),
    airTemp: scale(getI16(view, 10), 0.01),
    rh: scale(getU16(view, 12), 0.01),
    light: getU16(view, 14),
    soilTemp: scale(getI16(view, 16), 0.01),
    battery: scale(getU16(view, 18), 0.001),
    rssi: options.rssiDbm ?? null,
    snr: options.snrDb ?? null,
    diseaseClass: bytes[20],
    confidence: bytes[21],
    flags: bytes[5],
    hopCount: options.hopCount,
    sf: options.sf,
    airtimeMs: options.airtimeMs,
    rssiDbm: options.rssiDbm,
    snrDb: options.snrDb,
  };

  return { reading, crcOk: crcExpected === crcFound, crcExpected, crcFound };
}

function scale(value: number | null, factor: number): number | null {
  return value === null ? null : value * factor;
}

export function frameToHex(bytes: Uint8Array, separator = " "): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(separator);
}

export function parseHexFrame(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length !== FRAME_SIZE * 2) {
    throw new Error(`Expected ${FRAME_SIZE * 2} hex characters, got ${clean.length}`);
  }
  const bytes = new Uint8Array(FRAME_SIZE);
  for (let i = 0; i < FRAME_SIZE; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function hasFlag(flags: number, flag: number): boolean {
  return (flags & flag) !== 0;
}

// Flag bits live in `types.ts` with the other wire constants; re-exported here
// so frame consumers can take the strobe bit from the frame module.
export { FLAG_STROBE };

/**
 * Fold emulated deterrence outputs into the frame's flags byte.
 *
 * A set bit records that the gateway asked the relay on; it is not a
 * confirmation that any siren or strobe exists, sounded or flashed.
 */
export function deterrenceFlags(output: { siren: boolean; strobe: boolean }): number {
  return (output.siren ? FLAG_SIREN : 0) | (output.strobe ? FLAG_STROBE : 0);
}

export const FRAME_FLAGS = {
  disease: FLAG_DISEASE,
  valveOpen: FLAG_VALVE_OPEN,
  lowBattery: FLAG_LOW_BATTERY,
  abstain: FLAG_ABSTAIN,
  siren: FLAG_SIREN,
  strobe: FLAG_STROBE,
} as const;

export interface FrameField {
  offset: number;
  length: number;
  name: string;
  value: string;
  raw: string;
  color: string;
}

/** Field-by-field breakdown for the packet inspector. */
export function frameFields(bytes: Uint8Array): FrameField[] {
  const hex = (start: number, len: number) =>
    Array.from(bytes.slice(start, start + len))
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
  return [
    { offset: 0, length: 1, name: "magic", value: "0xB7", raw: hex(0, 1), color: "#14342b" },
    { offset: 1, length: 1, name: "version", value: `v${bytes[1]}`, raw: hex(1, 1), color: "#1f4d3c" },
    { offset: 2, length: 1, name: "node", value: String(bytes[2]), raw: hex(2, 1), color: "#2d6a4f" },
    {
      offset: 3,
      length: 2,
      name: "seq",
      value: String(new DataView(bytes.buffer, bytes.byteOffset).getUint16(3, true)),
      raw: hex(3, 2),
      color: "#40916c",
    },
    { offset: 5, length: 1, name: "flags", value: `0x${bytes[5].toString(16).padStart(2, "0")}`, raw: hex(5, 1), color: "#52b788" },
    { offset: 6, length: 2, name: "soil 15", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getUint16(6, true) / 100).toFixed(1)}%`, raw: hex(6, 2), color: "#3a7ca5" },
    { offset: 8, length: 2, name: "soil 45", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getUint16(8, true) / 100).toFixed(1)}%`, raw: hex(8, 2), color: "#4f94b8" },
    { offset: 10, length: 2, name: "air T", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getInt16(10, true) / 100).toFixed(1)}°C`, raw: hex(10, 2), color: "#e9a23b" },
    { offset: 12, length: 2, name: "RH", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getUint16(12, true) / 100).toFixed(0)}%`, raw: hex(12, 2), color: "#f0b95e" },
    { offset: 14, length: 2, name: "light", value: `${new DataView(bytes.buffer, bytes.byteOffset).getUint16(14, true)} lx`, raw: hex(14, 2), color: "#c9a227" },
    { offset: 16, length: 2, name: "soil T", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getInt16(16, true) / 100).toFixed(1)}°C`, raw: hex(16, 2), color: "#b5452f" },
    { offset: 18, length: 2, name: "battery", value: `${(new DataView(bytes.buffer, bytes.byteOffset).getUint16(18, true) / 1000).toFixed(2)} V`, raw: hex(18, 2), color: "#8a5a2b" },
    { offset: 20, length: 1, name: "disease", value: String(bytes[20]), raw: hex(20, 1), color: "#b5452f" },
    { offset: 21, length: 1, name: "conf", value: `${bytes[21]}%`, raw: hex(21, 1), color: "#d06a52" },
    { offset: 22, length: 2, name: "CRC", value: `0x${new DataView(bytes.buffer, bytes.byteOffset).getUint16(22, true).toString(16).padStart(4, "0")}`, raw: hex(22, 2), color: "#55554b" },
  ];
}
