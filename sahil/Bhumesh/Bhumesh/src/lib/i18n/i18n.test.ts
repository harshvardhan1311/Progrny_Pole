import { afterEach, describe, expect, it, vi } from "vitest";
import { doi } from "./doi";
import { en } from "./en";
import { hi } from "./hi";
import { DEFAULT_LANG, LANGS, isLang, speechLang, t, type Lang } from "./index";
import { MAX_START_INPUT_AGE_MS } from "@/lib/freshness";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const keys = (dict: Record<string, string>): string[] => Object.keys(dict).sort();

describe("i18n dictionaries", () => {
  it("have identical key sets across English, Hindi and Dogri", () => {
    expect(keys(hi as Record<string, string>)).toEqual(keys(en as Record<string, string>));
    expect(keys(doi as Record<string, string>)).toEqual(keys(en as Record<string, string>));
    expect(keys(en as Record<string, string>).length).toBeGreaterThan(30);
  });

  it("uses the documented default and language metadata", () => {
    expect(DEFAULT_LANG).toBe("hi");
    expect(LANGS.map((l) => l.id)).toEqual(["en", "hi", "doi"]);
    expect(LANGS.find((l) => l.id === "doi")?.native).toBe("डोगरी");
  });
});

describe("START freshness copy", () => {
  const limit = MAX_START_INPUT_AGE_MS / 60_000;
  const keys = ["safety.startBlocked", "safety.staleInput"] as const;

  it("states the shared minute limit in every language", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      for (const key of keys) {
        const text = t(lang, key, { n: limit });
        expect(text).not.toContain("{n}");
        expect(text.match(/(\d+)\s*min/)?.[1]).toBe(String(limit));
        expect(Number(text.match(/(\d+)\s*min/)?.[1])).toBe(limit);
      }
    }
  });

  it("never hardcodes a stale count in the templates", () => {
    for (const dict of [en, hi, doi] as Record<string, string>[]) {
      for (const key of keys) {
        expect(dict[key]).toContain("{n}");
        expect(dict[key]).not.toMatch(/\d+\s*min/);
        expect(dict[key]).not.toContain("10 मिनट");
        expect(dict[key]).not.toMatch(/\b10\b/);
      }
      expect(dict["safety.staleInput"]).not.toBe(dict["safety.startBlocked"]);
    }
  });

  it("keeps the stale message actionable: reading, refresh and Stop", () => {
    expect(t("en", "safety.staleInput", { n: limit })).toMatch(/reading.*too old/i);
    expect(t("en", "safety.staleInput", { n: limit })).toMatch(/refresh/i);
    expect(t("en", "safety.staleInput", { n: limit })).toMatch(/stop remains available/i);
    for (const lang of ["hi", "doi"] as const) {
      expect(t(lang, "safety.staleInput", { n: limit })).toMatch(/[\u0900-\u097f]/);
    }
  });
});

describe("t", () => {
  it("returns the dictionary value for a known key", () => {
    expect(t("en", "nav.today")).toBe("Today");
    expect(t("hi", "nav.today")).toBe("आज");
    expect(t("doi", "nav.water")).toBe("पाणी");
  });

  it("interpolates named variables", () => {
    expect(t("en", "guard.remaining", { seconds: 20 })).toBe("20 s remaining");
    expect(t("hi", "guard.remaining", { seconds: 20 })).toBe("20 सेकंड बाकी");
    expect(t("doi", "guard.remaining", { seconds: 5 })).toBe("5 सेकंड बाकी");
  });

  it("leaves unknown placeholders untouched", () => {
    expect(t("en", "guard.remaining", {})).toBe("{seconds} s remaining");
    expect(t("en", "guard.remaining", { other: 1 })).toBe("{seconds} s remaining");
  });

  it("falls back to English when the selected dictionary lacks a key", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mutableHi = hi as unknown as Record<string, string>;
    const saved = mutableHi["nav.today"];
    delete mutableHi["nav.today"];
    try {
      expect(t("hi", "nav.today")).toBe(en["nav.today"]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"nav.today"'));
    } finally {
      mutableHi["nav.today"] = saved;
    }
  });

  it("returns the key itself when English also lacks it, warning outside production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t("hi", "missing.key")).toBe("missing.key");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("suppresses the missing-key warning in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t("en", "missing.key")).toBe("missing.key");
    expect(warn).not.toHaveBeenCalled();
  });

  it("degrades an unknown language tag to the default instead of throwing", () => {
    expect(t("fr" as Lang, "nav.today")).toBe(hi["nav.today"]);
    expect(isLang("fr")).toBe(false);
    expect(isLang("doi")).toBe(true);
  });
});

describe("speechLang", () => {
  it("maps English to en-IN and Hindi/Dogri to the Hindi voice", () => {
    expect(speechLang("en")).toBe("en-IN");
    expect(speechLang("hi")).toBe("hi-IN");
    expect(speechLang("doi")).toBe("hi-IN");
    expect(speechLang("fr" as Lang)).toBe("hi-IN");
  });
});

describe("field3d and spray reason localization", () => {
  const keys = [
    "field3d.title",
    "field3d.subtitle",
    "field3d.waterPct",
    "field3d.probeShallow",
    "field3d.probeDeep",
    "field3d.inspectPole",
    "field3d.closeInspect",
    "spray.reason.rainNow",
    "spray.reason.rainSoon",
    "spray.reason.windHigh",
    "spray.reason.windCalm",
    "spray.reason.tempHigh",
    "spray.reason.tempLow",
    "spray.reason.rhLow",
    "spray.reason.sunHigh",
    "spray.reason.generic",
  ] as const;

  it("provides localized non-empty Devanagari strings across hi and doi", () => {
    for (const k of keys) {
      expect(en[k as keyof typeof en]?.length).toBeGreaterThan(0);
      expect(hi[k as keyof typeof hi]).toMatch(/[\u0900-\u097f]/);
      expect(doi[k as keyof typeof doi]).toMatch(/[\u0900-\u097f]/);
    }
  });
});
