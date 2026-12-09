import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/en";
import { hi } from "@/lib/i18n/hi";
import { doi } from "@/lib/i18n/doi";
import { t, type Lang } from "@/lib/i18n";
import { SCHEMES, SCHEME_DEFINITIONS, SNAPSHOT_DATE } from "@/lib/schemes/data";
import { SCHEME_QUESTIONS } from "@/lib/schemes/questions";
import { matchScheme } from "@/lib/schemes/match";
import type { SchemeAnswers, SchemeMatch, SchemeProfile } from "@/lib/schemes/types";
import { MANDI_STATUS, MSP_ROWS } from "@/lib/market/data";
import type { SeasonLedger } from "@/lib/market/types";
import type { Plot } from "@/lib/types";
import { MoreView } from "./MoreView";
import { MarketView, LedgerContent, MspContent } from "./MarketView";
import { SchemeDetail, SchemeList, SchemesView } from "./SchemesView";
import { fmtDateLong, type FarmerViewProps } from "./model";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

const PROFILE: SchemeProfile = {
  state: "J&K",
  district: "Jammu",
  landHa: 0.02,
  crops: ["wheat"],
  irrigated: true,
  hasSoilCard: false,
};

const PLOT: Plot = {
  id: "plot-a",
  poleId: "pole-1",
  farmer: "Test",
  crop: "wheat",
  growthStage: "mid",
  name: "North field",
  areaHa: 0.02,
  variety: "HD-3086",
  sowingDate: "2026-11-01",
  storedMm: 10,
  tawMm: 100,
  soilCard: { sampledOn: "2026-01-01", nitrogen: 200, phosphorus: 20, potassium: 130, pH: 7, ec: 0.2, organicCarbon: 0.5 },
} as unknown as Plot;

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

function detail(
  id: string,
  lang: Lang,
  answers: SchemeAnswers,
  overrides: Partial<SchemeMatch> = {},
  stale = false,
) {
  const scheme = SCHEMES.find((entry) => entry.id === id);
  if (!scheme) throw new Error(`no scheme ${id}`);
  const match: SchemeMatch = {
    ...matchScheme(definition(id), PROFILE, answers),
    ...overrides,
  };
  return renderToStaticMarkup(
    createElement(SchemeDetail, {
      lang,
      scheme,
      match,
      questions: SCHEME_QUESTIONS.filter((question) => question.schemeId === id),
      answers,
      onAnswer: () => {},
      onBack: () => {},
      checking: false,
      checkFailure: null,
      onRetryCheck: () => {},
      stale,
      snapshotDate: SNAPSHOT_DATE,
    }),
  );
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

const WITH_REVENUE: SeasonLedger = {
  ...LEDGER,
  irrigationEvents: 4,
  waterLitres: 1200,
  rainfallMm: 18.5,
  yieldTHa: 3.2,
  yieldSeasonId: "season-1",
  yieldCrop: "wheat",
  yieldSeason: { id: "season-1", sowingDate: "2025-11-01", harvestDate: "2026-04-15" },
  mspPerQuintalInr: 2585,
  mspSeason: "RMS 2026-27",
  mspCropYear: "2025-26",
  estimatedRevenueAtMspInr: 1654,
};

function moreProps(lang: Lang): FarmerViewProps {
  const plot = { ...PLOT } as unknown as Plot;
  const pole = { id: "pole-1", nodeId: 1, plotId: "plot-a", mode: "simulated" };
  return {
    lang,
    plot,
    pole,
    online: false,
    onNavigate: () => {},
    onOpenLanguage: () => {},
    snapshot: {
      now: Date.now(),
      plots: [plot],
      poles: [pole],
      latest: {},
      decisions: [],
      commands: [],
      diagnoses: [],
      alerts: [],
      spray: [],
      seasons: [],
      weather: { daily: [], hourly: [] },
    },
  } as unknown as FarmerViewProps;
}

describe("schemes screen render", () => {
  it("shows loading and a back action before any read completes", () => {
    const html = renderToStaticMarkup(
      createElement(SchemesView, {
        lang: "en",
        plot: PLOT,
        answers: {},
        onAnswers: () => {},
        onBack: () => {},
      }),
    );
    expect(html).toContain(t("en", "scheme.loading"));
    expect(html).toContain(t("en", "scheme.back"));
    expect(html).not.toContain("Ready to check");
  });

  it("keeps PMFBY, PM-KUSUM and KCC at Needs information with all answers favourable", () => {
    for (const id of ["pmfby", "pmkusum-b", "kcc"]) {
      const html = detail(id, "en", allTrue(id));
      expect(html, id).toContain(t("en", "scheme.verdict.check"));
      expect(html, id).not.toContain(t("en", "scheme.verdict.likely"));
    }
  });

  it("keeps every scheme at Needs information with no answers", () => {
    for (const scheme of SCHEMES) {
      const html = detail(scheme.id, "en", {});
      expect(html, scheme.id).toContain(t("en", "scheme.verdict.check"));
    }
  });

  it("shows a hard failure as not applicable and does not upgrade it for a favourable gate", () => {
    const failed = detail("pmkisan", "en", { landInOwnName: false });
    expect(failed).toContain(t("en", "scheme.verdict.unlikely"));

    const upgraded = detail("pmkisan", "en", { landInOwnName: false }, {
      verdict: "unlikely",
      reasons: [
        { key: "stateGateUnverified", weight: "required", kind: "dataset", ok: true },
      ],
    });
    expect(upgraded).toContain(t("en", "scheme.verdict.unlikely"));
    expect(upgraded).not.toContain(t("en", "scheme.verdict.likely"));
  });

  it("renders dataset gates as read-only facts with an unknown regional gate", () => {
    const html = detail("pmfby", "en", allTrue("pmfby"));
    const questions = SCHEME_QUESTIONS.filter((question) => question.schemeId === "pmfby");

    expect(html).toContain(t("en", "scheme.readOnlyFact"));
    expect(html).toContain(t("en", "scheme.gate.stateGateUnverified"));
    expect(html).toContain(t("en", "scheme.reason.datasetUnknown"));
    expect(html).toContain(t("en", "scheme.gate.pmfby.cutOffDatesUnread").replace(/&/g, "&amp;"));
    expect(html).not.toContain('name="scheme-pmfby-cutOffDatesUnread"');
    expect((html.match(/type="radio"/g) ?? []).length).toBe(questions.length * 3);
  });

  it("always pairs a verdict with its source date and disclaimer", () => {
    const html = detail("pmfby", "en", allTrue("pmfby"));
    expect(html).toContain(fmtDateLong("en", SNAPSHOT_DATE));
    expect(html).toContain(t("en", "scheme.disclaimer"));
    expect(html).toContain(t("en", "scheme.fetchedOn", { date: fmtDateLong("en", SNAPSHOT_DATE) }));
  });

  it("marks a stale snapshot instead of silently reusing the verdict", () => {
    const html = detail("pmfby", "en", allTrue("pmfby"), {}, true);
    expect(html).toContain(t("en", "scheme.staleRow"));
  });

  it("localizes scheme questions and never substitutes Hindi for Dogri", () => {
    const question = SCHEME_QUESTIONS.find((entry) => entry.schemeId === "pmfby");
    if (!question) throw new Error("no pmfby question");

    const hi = detail("pmfby", "hi", {});
    expect(hi).toContain(question.label.hi);

    const doi = detail("pmfby", "doi", {});
    expect(doi).toContain(question.label.doi);

    const screen = renderToStaticMarkup(
      createElement(SchemesView, {
        lang: "doi",
        plot: PLOT,
        answers: {},
        onAnswers: () => {},
        onBack: () => {},
      }),
    );
    expect(screen).toContain(t("doi", "services.doiDraft"));

    const scheme = SCHEMES.find((entry) => entry.id === "pmfby");
    const note = scheme?.localizedNotes?.[0];
    if (note) expect(hi).toContain(note.hi);
  });

  it("leaves an unanswered question unselected and reflects only stated answers", () => {
    const questions = SCHEME_QUESTIONS.filter((question) => question.schemeId === "pmfby");
    expect((detail("pmfby", "en", {}).match(/checked=""/g) ?? []).length).toBe(0);

    const answered: SchemeAnswers = Object.fromEntries(questions.map((question) => [question.key, true]));
    expect((detail("pmfby", "en", answered).match(/checked=""/g) ?? []).length).toBe(questions.length);

    const explicitUnknown: SchemeAnswers = { [questions[0].key]: null };
    expect((detail("pmfby", "en", explicitUnknown).match(/checked=""/g) ?? []).length).toBe(1);
  });

  it("lists each scheme with its verdict, window and stale marker", () => {
    const matches = SCHEMES.map((scheme) =>
      matchScheme(definition(scheme.id), PROFILE, allTrue(scheme.id)),
    );
    const html = renderToStaticMarkup(
      createElement(SchemeList, {
        lang: "en",
        schemes: SCHEMES,
        matches,
        stale: true,
        onOpen: () => {},
      }),
    );
    expect(html).toContain(t("en", "scheme.staleRow"));
    expect(html).toContain(t("en", "scheme.verdict.check"));
    expect(html).toContain(t("en", "scheme.window.seasonal"));
    expect(html).not.toContain("Eligible");
  });
});

describe("market screen render", () => {
  it("shows loading and a back action before any read completes", () => {
    const html = renderToStaticMarkup(
      createElement(MarketView, { lang: "en", plot: PLOT, onBack: () => {} }),
    );
    expect(html).toContain(t("en", "market.loading"));
    expect(html).toContain(t("en", "market.back"));
  });

  it("labels MSP as demo-year, dated and official, never as the current market price", () => {
    const html = renderToStaticMarkup(
      createElement(MspContent, {
        lang: "en",
        plot: PLOT,
        data: { msp: MSP_ROWS, mandi: MANDI_STATUS },
      }),
    );
    expect(html).toContain("For demo crop year 2025-26");
    expect(html).toContain(t("en", "market.notCurrent"));
    expect(html).toContain("RMS 2026-27");
    expect(html).toContain("2025-26");
    expect(html).toContain("1 Oct 2025");
    expect(html).toContain("per quintal");
    expect(html).toContain("₹2,585");
    expect(html).toContain("PIB release 2173567");
    expect(html).toContain("https://pib.gov.in/PressReleasePage.aspx?PRID=2173567");
    expect(html).toContain(t("en", "market.grade.none"));
    expect(html.toLowerCase()).not.toContain("current market price");
  });

  it("shows both paddy grades as separate rows", () => {
    const paddy = { ...PLOT, crop: "paddy" } as unknown as Plot;
    const html = renderToStaticMarkup(
      createElement(MspContent, {
        lang: "en",
        plot: paddy,
        data: { msp: MSP_ROWS, mandi: MANDI_STATUS },
      }),
    );
    expect(html).toContain(t("en", "market.grade.common"));
    expect(html).toContain(t("en", "market.grade.gradeA").replace(/'/g, "&#x27;"));
    expect(html).toContain("₹2,369");
    expect(html).toContain("₹2,389");
  });

  it("states that the mandi feed is unavailable and invents no price", () => {
    const html = renderToStaticMarkup(
      createElement(MspContent, {
        lang: "en",
        plot: PLOT,
        data: { msp: MSP_ROWS, mandi: MANDI_STATUS },
      }),
    );
    const mandi = html.slice(html.indexOf(t("en", "market.mandiTitle")));
    expect(mandi).toContain("Live mandi feed unavailable");
    expect(mandi).toContain("https://agmarknet.gov.in");
    expect(mandi).not.toContain("₹");
    expect(mandi).not.toContain("per quintal");
  });

  it("keeps every nullable ledger figure null rather than zero", () => {
    const html = renderToStaticMarkup(
      createElement(LedgerContent, { lang: "en", plot: PLOT, ledger: LEDGER }),
    );
    expect(html).toContain(t("en", "market.revenueNone"));
    expect(html).toContain(t("en", "market.inputCostNone"));
    expect(html).toContain(t("en", "market.carbonNone"));
    expect(html).toContain(t("en", "market.rainNone"));
    expect(html).toContain(t("en", "market.waterNone"));
    expect(html).not.toContain("₹");
  });

  it("separates recorded water, seeded rain, past yield, arithmetic and origin", () => {
    const html = renderToStaticMarkup(
      createElement(LedgerContent, { lang: "en", plot: PLOT, ledger: WITH_REVENUE }),
    );
    expect(html).toContain(t("en", "market.waterNotMeasured"));
    expect(html).toContain(t("en", "market.waterCount"));
    expect(html).toContain("4");
    expect(html).toContain("1,200 L");
    expect(html).toContain("18.5 mm");
    expect(html).toContain("seeded demo profile");
    expect(html).toContain("season-1");
    expect(html).toContain("1 Nov 2025");
    expect(html).toContain("15 Apr 2026");
    expect(html).toContain(t("en", "market.formula"));
    expect(html).toContain("₹1,654");
    expect(html).toContain(t("en", "market.originValue"));
    expect(html).toContain(t("en", "market.waterWindowValue"));
  });

  it("renders localized MSP and ledger headings in Hindi and Dogri", () => {
    for (const lang of ["hi", "doi"] as const) {
      const msp = renderToStaticMarkup(
        createElement(MspContent, {
          lang,
          plot: PLOT,
          data: { msp: MSP_ROWS, mandi: MANDI_STATUS },
        }),
      );
      expect(msp).toContain(t(lang, "market.demoYear"));
      expect(msp).toContain(t(lang, "market.mandiUnavailable"));

      const ledger = renderToStaticMarkup(
        createElement(LedgerContent, { lang, plot: PLOT, ledger: LEDGER }),
      );
      expect(ledger).toContain(t(lang, "market.inputCostNone"));
      expect(ledger).toContain(t(lang, "market.carbonNone"));
    }
  });
});

describe("More wiring", () => {
  it("offers both services and the season ledger in every language", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      const html = renderToStaticMarkup(createElement(MoreView, moreProps(lang)));
      expect(html).toContain(t(lang, "services.schemes"));
      expect(html).toContain(t(lang, "services.market"));
      expect(html).toContain(t(lang, "services.ledger"));
      expect(html).toContain(t(lang, "services.open"));
      expect(html).not.toContain("Not built in this round");
    }
  });

  it("keeps the remaining gaps explicit and drops the old not-built key", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      const html = renderToStaticMarkup(createElement(MoreView, moreProps(lang)));
      for (const key of [
        "more.gapHardware",
        "more.gapFederation",
        "more.gapTrap",
        "more.gapVariety",
        "more.gapAccuracy",
        "more.gapLoopback",
      ]) {
        expect(html, `${lang} ${key}`).toContain(t(lang, key));
      }
    }
    expect(Object.prototype.hasOwnProperty.call(en, "more.notBuilt")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hi, "more.notBuilt")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(doi, "more.notBuilt")).toBe(false);
  });
});
