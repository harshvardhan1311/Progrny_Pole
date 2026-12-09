import { describe, expect, it, vi } from "vitest";
import { SCHEME_DEFINITIONS } from "./data";
import { SCHEME_QUESTIONS } from "./questions";
import type { LocalizedText, Scheme, SchemeAnswers, SchemeMatch } from "./types";

// Route tests isolate persistence: these endpoints only read the supplied plot.
vi.mock("@/lib/store", () => ({
  listPlots: () => [{ id: "plot-a", crop: "wheat", areaHa: 0.02, irrigationSource: "well", soilCard: null }],
}));
import { GET, POST } from "../../../app/api/schemes/route";

function favourableAnswers(): SchemeAnswers {
  return Object.fromEntries(SCHEME_QUESTIONS.map(({ key }) => [key, true]));
}

async function postAnswers(answers: SchemeAnswers): Promise<{ matches: SchemeMatch[]; evaluationDate: string }> {
  const response = await POST(new Request("http://localhost/api/schemes", {
    method: "POST", body: JSON.stringify({ plotId: "plot-a", answers }),
  }));
  expect(response.status).toBe(200);
  return response.json();
}

describe("scheme API serializable form contract", () => {
  it("exposes exactly one complete localized question for every answer key per scheme", async () => {
    const response = await GET();
    const body = await response.json();
    expect(Array.isArray(body.questions)).toBe(true);
    const questions = body.questions ?? [];
    expect(questions).toEqual(SCHEME_QUESTIONS);
    expect(JSON.parse(JSON.stringify(SCHEME_QUESTIONS))).toEqual(SCHEME_QUESTIONS);
    expect(questions.every((q: { schemeId: string }) => SCHEME_DEFINITIONS.some((def) => def.id === q.schemeId))).toBe(true);
    for (const def of SCHEME_DEFINITIONS) {
      const expected = [...new Set(def.rules.flatMap((rule) => rule.answers ?? []))].sort();
      const actual = questions.filter((q: { schemeId: string }) => q.schemeId === def.id);
      expect(actual.map((q: { key: string }) => q.key).sort()).toEqual(expected);
      for (const q of actual) {
        for (const locale of ["en", "hi", "doi"]) {
          expect(q.label[locale].trim().length).toBeGreaterThan(0);
          if (q.hint) expect(q.hint[locale].trim().length).toBeGreaterThan(0);
        }
      }
    }
    expect(JSON.stringify(body)).not.toContain("evaluate");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("provides complete substantive translations without removing English fields", async () => {
    const { schemes } = await (await GET()).json();
    for (const scheme of schemes) {
      for (const [localized, english] of [
        [scheme.localizedBenefit, scheme.benefit],
        [scheme.localizedWindowNote, scheme.windowNote],
        [scheme.localizedGateNote, scheme.stateGateNote],
      ]) {
        expect(localized?.en).toBe(english);
        for (const locale of ["hi", "doi"]) expect(localized?.[locale]?.trim().length).toBeGreaterThan(0);
      }
      for (const [localized, english] of [
        [scheme.localizedDocuments, scheme.documents], [scheme.localizedNotes, scheme.notes],
      ]) {
        expect(localized?.map((text: LocalizedText) => text.en)).toEqual(english);
        for (const text of localized ?? []) {
          expect(text.hi.trim().length).toBeGreaterThan(0);
          expect(text.doi.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it.each([
    ["2026-11-24", false],
    ["2026-11-25", false],
    ["2026-11-30", false],
    ["2027-05-23", false], // 180 days after the fetchedOn date.
    ["2027-05-24", true], // 181 days after the fetchedOn date.
  ])("uses the request-time date %s for all-favourable answers (stale=%s)", async (date, stale) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${date}T12:00:00Z`));
    try {
      const body = await postAnswers(favourableAnswers());
      expect(body.evaluationDate).toBe(date);
      expect(body.matches).toHaveLength(6);
      for (const match of body.matches) {
        expect(match.fetchedOn).toBe("2026-11-24");
        expect(match.stale).toBe(stale);
      }
      expect(body.matches.find((match) => match.schemeId === "pmkisan")?.verdict).toBe("likely");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps mandatory e-KYC as a required unknown readiness gap in the API", async () => {
    const answers = { ...favourableAnswers(), eKycComplete: null };
    const { matches } = await postAnswers(answers);
    const pmkisan = matches.find((match) => match.schemeId === "pmkisan");
    expect(pmkisan?.verdict).toBe("check");
    expect(pmkisan?.reasons.find((reason) => reason.key === "pmkisan.eKycComplete")).toEqual({
      key: "pmkisan.eKycComplete", weight: "required", kind: "answer", ok: null,
    });
  });
});

describe("corrected facts in the shipped scheme response", () => {
  async function shipped(id: string): Promise<Scheme> {
    const { schemes } = await (await GET()).json();
    const scheme = schemes.find((entry: Scheme) => entry.id === id);
    expect(scheme).toBeDefined();
    return scheme;
  }

  it("ships PMFBY voluntary-all, regional sharing, Aadhaar proof and current-version provenance", async () => {
    const scheme = await shipped("pmfby");
    const notes = scheme.notes.join(" ");
    expect(notes).toContain("voluntary for all farmers, including SAO/KCC loanee farmers");
    expect(scheme.benefit).toContain("50:50, except Himalayan and North-Eastern states/UTs at 90:10");
    expect(scheme.benefit).toContain("Operational Guidelines 2023");
    expect(scheme.benefit).toContain("effective Kharif 2023 onwards; read 24 November 2026");
    expect(notes).toContain("2020 guidelines are historical corroboration, superseded by the 2023 version");
    expect(notes).toContain("Aadhaar is mandatory from Kharif 2017");
    expect(notes).toContain("enrolment with proof under notification 334 dated 8 February 2017");
    expect(scheme.documents.join(" ")).toContain("proof of Aadhaar enrolment when Aadhaar is not yet issued");
    expect(scheme.verified).toBe("official-linked");
    expect(notes).toContain("pmfby.amnex.co.in, a non-government host");
    expect(scheme.deadline).toBeNull();
    expect(scheme.stateGate).toBe("unverified");
    expect(`${scheme.benefit} ${notes} ${scheme.windowNote}`).not.toMatch(/compulsory|preferred|15 July|15 December/i);
  });

  it("ships the J&K 50/at-least-30/at-most-20 split without mixing the general-state split", async () => {
    const scheme = await shipped("pmkusum-b");
    const central = Number(scheme.benefit.match(/central financial assistance is (\d+)%/)?.[1]);
    const state = Number(scheme.benefit.match(/State subsidy at least (\d+)%/)?.[1]);
    const farmer = Number(scheme.benefit.match(/farmer contribution at most (\d+)%/)?.[1]);
    expect([central, state, farmer]).toEqual([50, 30, 20]);
    expect(central + state + farmer).toBe(100);
    expect(scheme.benefit).toContain("The general 30:30:40 split must not be combined with the J&K 50% central share");
    expect(scheme.notes.join(" ")).toContain("Separate central-only route without State subsidy: J&K central assistance 50%, farmer contribution 50%");
    expect(scheme.stateGate).toBe("unverified");
    expect(scheme.windowNote).toContain("afterwards is unknown");
    expect(scheme.benefit).not.toContain("remaining up to 40%");
  });

  it("ships elected-office and MTS/Class IV/Group D exclusions with mandatory e-KYC", async () => {
    const scheme = await shipped("pmkisan");
    expect(scheme.notes.join(" ")).toContain("Employment and pension exclusions exempt MTS/Class IV/Group D categories");
    expect(scheme.notes.join(" ")).toContain("Former or present Ministers, MPs, MLAs, MLCs, Mayors and District Panchayat Chairpersons");
    expect(scheme.documents.join(" ")).toContain("e-KYC completion for registered farmers (mandatory on the portal)");
    const { questions } = await (await GET()).json();
    expect(questions.find((q: { schemeId: string; key: string }) => q.schemeId === "pmkisan" && q.key === "noElectedOffice")?.label.en)
      .toContain("former/present Minister, MP, MLA, MLC, Mayor or District Panchayat Chairperson");
  });
});
