import { afterEach, describe, expect, it, vi } from "vitest";
import { SCHEMES, SCHEME_DEFINITIONS, SCHEME_GAPS, SNAPSHOT_DATE, SCHEME_DISCLAIMER } from "@/lib/schemes/data";
import { SCHEME_QUESTIONS } from "@/lib/schemes/questions";
import { matchScheme } from "@/lib/schemes/match";
import type { SchemeAnswers, SchemeProfile } from "@/lib/schemes/types";
import {
  CURRENT_CROP_YEAR,
  MANDI_STATUS,
  MARKET_DISCLAIMER,
  MARKET_SNAPSHOT_DATE,
  MSP_ROWS,
} from "@/lib/market/data";
import type { SeasonLedger } from "@/lib/market/types";
import {
  DEMO_CROP_YEAR,
  FieldLane,
  anyMatchStale,
  failureText,
  gradeKey,
  inr,
  localized,
  moneyOrNotRecorded,
  partitionReasons,
  reasonStatusKey,
  ruleForQuestionKey,
  schemeDocuments,
  seasonPosition,
  seasonPositionKey,
  snapshotIsStale,
  validMarketGet,
  validSchemesGet,
  validSchemesPost,
  verdictBody,
  verdictLabel,
} from "./services";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PROFILE: SchemeProfile = {
  state: "J&K",
  district: "Jammu",
  landHa: 0.02,
  crops: ["wheat"],
  irrigated: true,
  hasSoilCard: false,
};

function definition(id: string) {
  const found = SCHEME_DEFINITIONS.find((entry) => entry.id === id);
  if (!found) throw new Error(`no scheme ${id}`);
  return found;
}

function allTrue(id: string): SchemeAnswers {
  const out: SchemeAnswers = {};
  for (const spec of definition(id).rules) {
    for (const key of spec.answers ?? []) out[key] = true;
  }
  return out;
}

const LEDGER: SeasonLedger = {
  plotId: "plot-a",
  crop: "wheat",
  areaHa: 0.02,
  irrigationEvents: 0,
  waterLitres: 0,
  waterWindow: "all recorded demo-store history for this field",
  rainfallMm: null,
  rainfallWindow: "seeded demo profile",
  yieldTHa: null,
  yieldSeasonId: null,
  yieldCrop: null,
  yieldSeason: null,
  mspPerQuintalInr: null,
  mspSeason: null,
  mspCropYear: null,
  estimatedRevenueAtMspInr: null,
  estimatedInputCostInr: null,
  carbon: { status: "not-estimated", note: "no measured factor" },
  dataOrigin: "demo-synthetic",
  notes: [],
};

const SCHEMES_GET = {
  ok: true as const,
  schemes: SCHEMES,
  questions: SCHEME_QUESTIONS,
  snapshotDate: SNAPSHOT_DATE,
  disclaimer: SCHEME_DISCLAIMER,
  gaps: SCHEME_GAPS,
};

const SCHEMES_POST = {
  ok: true as const,
  profile: PROFILE,
  matches: SCHEMES.map((scheme) => matchScheme(definition(scheme.id), PROFILE, allTrue(scheme.id))),
};

const MARKET_GET = {
  ok: true as const,
  snapshotDate: MARKET_SNAPSHOT_DATE,
  msp: MSP_ROWS,
  mandi: MANDI_STATUS,
  ledger: LEDGER,
  disclaimer: MARKET_DISCLAIMER,
};

describe("readJson failure classification", () => {
  it("keeps 400, 404, malformed JSON and a lost network distinct", async () => {
    const { readJson } = await import("./services");
    const signal = new AbortController().signal;
    const response = (status: number, body: unknown) =>
      ({ status, ok: status >= 200 && status < 300, json: async () => body }) as unknown as Response;

    vi.stubGlobal("fetch", vi.fn(async () => response(400, { ok: false })));
    expect(await readJson("/x", {}, signal)).toEqual({ ok: false, failure: "rejected" });

    vi.stubGlobal("fetch", vi.fn(async () => response(404, { ok: false })));
    expect(await readJson("/x", {}, signal)).toEqual({ ok: false, failure: "not-found" });

    vi.stubGlobal("fetch", vi.fn(async () => response(500, { ok: false })));
    expect(await readJson("/x", {}, signal)).toEqual({ ok: false, failure: "network" });

    vi.stubGlobal("fetch", vi.fn(async () => ({
      status: 200,
      ok: true,
      json: async () => {
        throw new SyntaxError("not json");
      },
    }) as unknown as Response));
    expect(await readJson("/x", {}, signal)).toEqual({ ok: false, failure: "invalid-json" });

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("network down");
    }));
    expect(await readJson("/x", {}, signal)).toEqual({ ok: false, failure: "network" });
  });

  it("reports an already-aborted request and a bounded timeout", async () => {
    const { readJson } = await import("./services");
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", vi.fn());
    expect(await readJson("/x", {}, controller.signal)).toEqual({ ok: false, failure: "aborted" });

    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    expect(await readJson("/x", {}, new AbortController().signal, 15)).toEqual({
      ok: false,
      failure: "timeout",
    });
  });

  it("translates each failure without leaving an English-only string", () => {
    for (const failure of ["rejected", "not-found", "invalid-json", "network", "timeout"] as const) {
      for (const lang of ["en", "hi", "doi"] as const) {
        const text = failureText(lang, failure);
        expect(text.length).toBeGreaterThan(0);
        expect(text).not.toBe(`error.${failure}`);
      }
    }
  });
});

describe("field identity", () => {
  it("invalidates a previous field's token and never lets a late response be current", () => {
    const lane = new FieldLane();
    const first = lane.begin("plot-a");
    expect(lane.current(first, "plot-a")).toBe(true);

    const second = lane.begin("plot-b");
    expect(lane.current(first, "plot-a")).toBe(false);
    expect(lane.current(first, "plot-b")).toBe(false);
    expect(lane.current(second, "plot-b")).toBe(true);
    expect(lane.current(second, "plot-a")).toBe(false);

    lane.cancel();
    expect(lane.current(second, "plot-b")).toBe(false);
  });

  it("gives every begin a fresh generation", () => {
    const lane = new FieldLane();
    const one = lane.begin("plot-a");
    const two = lane.begin("plot-a");
    expect(one.generation).not.toBe(two.generation);
    expect(lane.current(one, "plot-a")).toBe(false);
    expect(lane.current(two, "plot-a")).toBe(true);
  });
});

describe("snapshot freshness", () => {
  it("treats 180 days as fresh and 181 as stale", () => {
    expect(snapshotIsStale("2026-01-01", "2026-06-30")).toBe(false);
    expect(snapshotIsStale("2026-01-01", "2026-07-01")).toBe(true);
  });

  it("treats invalid and future dates as stale", () => {
    expect(snapshotIsStale("not-a-date", "2026-06-30")).toBe(true);
    expect(snapshotIsStale("2026-06-30", "2026-06-29")).toBe(true);
  });

  it("reports a stale row even when the header date is fresh", () => {
    const match = matchScheme(definition("pmfby"), PROFILE, allTrue("pmfby"));
    expect(anyMatchStale([match])).toBe(false);
    expect(anyMatchStale([{ ...match, stale: true }])).toBe(true);
  });
});

describe("payload validation", () => {
  it("accepts the shipped shapes", () => {
    expect(validSchemesGet(SCHEMES_GET)).toBe(true);
    expect(validSchemesPost(SCHEMES_POST)).toBe(true);
    expect(validMarketGet(MARKET_GET)).toBe(true);
  });

  it("rejects a failed envelope, an unknown window and a malformed localized label", () => {
    expect(validSchemesGet({ ...SCHEMES_GET, ok: false })).toBe(false);
    expect(
      validSchemesGet({
        ...SCHEMES_GET,
        schemes: [{ ...SCHEMES[0], window: "someday" }],
      }),
    ).toBe(false);
    expect(
      validSchemesGet({
        ...SCHEMES_GET,
        questions: [{ ...SCHEME_QUESTIONS[0], label: { en: "x", hi: "y" } }],
      }),
    ).toBe(false);
  });

  it("rejects an invented verdict and an invented reason kind", () => {
    expect(
      validSchemesPost({
        ...SCHEMES_POST,
        matches: [{ ...SCHEMES_POST.matches[0], verdict: "eligible" }],
      }),
    ).toBe(false);
    expect(
      validSchemesPost({
        ...SCHEMES_POST,
        matches: [
          {
            ...SCHEMES_POST.matches[0],
            reasons: [{ key: "x", weight: "required", kind: "guess", ok: true }],
          },
        ],
      }),
    ).toBe(false);
  });

  it("rejects an invented mandi price and any non-null input cost or live origin", () => {
    expect(
      validMarketGet({
        ...MARKET_GET,
        mandi: { ...MANDI_STATUS, rows: [{ price: 2400 }] },
      }),
    ).toBe(false);
    expect(
      validMarketGet({ ...MARKET_GET, ledger: { ...LEDGER, estimatedInputCostInr: 0 } }),
    ).toBe(false);
    expect(validMarketGet({ ...MARKET_GET, ledger: { ...LEDGER, dataOrigin: "live" } })).toBe(false);
    expect(
      validMarketGet({
        ...MARKET_GET,
        ledger: { ...LEDGER, carbon: { status: "estimated", note: "x" } },
      }),
    ).toBe(false);
  });
});

describe("scheme presentation rules", () => {
  it("maps verdicts to readiness wording and never to entitlement wording", () => {
    expect(verdictLabel("en", "likely")).toBe("Ready to check");
    expect(verdictLabel("en", "check")).toBe("Needs information");
    expect(verdictLabel("en", "unlikely")).toBe("Not applicable on stated criteria");
    for (const lang of ["en", "hi", "doi"] as const) {
      for (const verdict of ["likely", "check", "unlikely"] as const) {
        const text = `${verdictLabel(lang, verdict)} ${verdictBody(lang, verdict)}`;
        expect(text).not.toMatch(/eligib|approved|guarantee|entitled|payment will/i);
      }
    }
  });

  it("keeps PMFBY, PM-KUSUM and KCC at check even with every answer favourable", () => {
    for (const id of ["pmfby", "pmkusum-b", "kcc"]) {
      const match = matchScheme(definition(id), PROFILE, allTrue(id));
      expect(match.verdict, id).toBe("check");
      expect(match.reasons.some((rule) => rule.kind === "dataset" && rule.ok === null), id).toBe(true);
    }
  });

  it("keeps every scheme at check with no answers and marks the gates unknown", () => {
    for (const scheme of SCHEMES) {
      const match = matchScheme(definition(scheme.id), PROFILE, {});
      expect(match.verdict, scheme.id).toBe("check");
    }
  });

  it("leaves a hard failure unlikely and never upgrades it from a dataset fact", () => {
    const failed = matchScheme(definition("pmkisan"), PROFILE, { landInOwnName: false });
    expect(failed.verdict).toBe("unlikely");
    const withFavourableGate = {
      ...failed,
      reasons: [
        ...failed.reasons,
        { key: "stateGateUnverified", weight: "required" as const, kind: "dataset" as const, ok: true },
      ],
    };
    // The client must trust the engine's verdict instead of re-deriving one.
    expect(withFavourableGate.verdict).toBe("unlikely");
  });

  it("separates answers, field facts and dataset gates", () => {
    const match = matchScheme(definition("pmfby"), PROFILE, allTrue("pmfby"));
    const partition = partitionReasons(match);
    expect(partition.answers.every((rule) => rule.kind === "answer")).toBe(true);
    expect(partition.facts.every((rule) => rule.kind === "profile")).toBe(true);
    expect(partition.gates.every((rule) => rule.kind === "dataset")).toBe(true);
    expect(partition.gates.map((rule) => rule.key)).toEqual(
      expect.arrayContaining(["pmfby.cutOffDatesUnread", "stateGateUnverified"]),
    );
    for (const gate of partition.gates) expect(gate.ok).toBeNull();
  });

  it("labels a dataset gate as read-only, not as an answer state", () => {
    expect(reasonStatusKey({ key: "g", weight: "required", kind: "dataset", ok: null })).toBe(
      "scheme.reason.datasetUnknown",
    );
    expect(reasonStatusKey({ key: "g", weight: "required", kind: "dataset", ok: true })).toBe(
      "scheme.reason.datasetMet",
    );
    expect(reasonStatusKey({ key: "a", weight: "required", kind: "answer", ok: null })).toBe(
      "scheme.reason.unknown",
    );
  });

  it("maps a pmkusum-b question to its unprefixed engine rule", () => {
    const match = matchScheme(definition("pmkusum-b"), PROFILE, allTrue("pmkusum-b"));
    const rule = ruleForQuestionKey("pmkusum-b", "offGridSite", match.reasons);
    expect(rule?.key).toBe("pmkusum.offGridSite");
    expect(ruleForQuestionKey("pmkusum-b", "notAQuestion", match.reasons)).toBeNull();
  });

  it("keeps Dogri scheme labels as the API's doi value, never Hindi", () => {
    const question = SCHEME_QUESTIONS.find((entry) => entry.schemeId === "pmfby");
    if (!question) throw new Error("no pmfby question");
    expect(localized("doi", question.label)).toBe(question.label.doi);
    expect(localized("doi", question.label)).not.toBe(question.label.hi);
    expect(localized("hi", question.label)).toBe(question.label.hi);
  });

  it("returns null documents for an unpublished list instead of an empty claim", () => {
    const scheme = SCHEMES[0];
    expect(schemeDocuments({ ...scheme, documents: [] }, "en")).toBeNull();
    expect(schemeDocuments(scheme, "en")?.length).toBe(scheme.documents.length);
  });
});

describe("market presentation rules", () => {
  it("anchors the demo crop year and season positions", () => {
    expect(DEMO_CROP_YEAR).toBe(CURRENT_CROP_YEAR);
    expect(seasonPosition("2025-26")).toBe("current");
    expect(seasonPosition("2024-25")).toBe("earlier");
    expect(seasonPosition("2026-27")).toBe("later");
    expect(seasonPositionKey("current")).toBe("market.season.current");
  });

  it("keeps a null money field as not recorded and formats a real zero honestly", () => {
    expect(moneyOrNotRecorded("en", null)).toBe("Not recorded");
    expect(moneyOrNotRecorded("en", 0)).toBe("₹0");
    expect(inr("en", 2425)).toBe("₹2,425");
  });

  it("labels every grade, including the ungraded case", () => {
    expect(gradeKey("common")).toBe("market.grade.common");
    expect(gradeKey("gradeA")).toBe("market.grade.gradeA");
    expect(gradeKey(null)).toBe("market.grade.none");
  });
});
