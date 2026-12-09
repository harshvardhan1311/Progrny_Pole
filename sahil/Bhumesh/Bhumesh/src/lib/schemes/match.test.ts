import { describe, expect, it } from "vitest";
import { SCHEME_DEFINITIONS, SCHEMES, SCHEME_GAPS, SNAPSHOT_DATE } from "./data";
import { isStale, matchScheme, matchSchemes } from "./match";
import type { SchemeAnswers, SchemeDefinition, SchemeProfile } from "./types";

const PROFILE: SchemeProfile = {
  state: "J&K",
  district: "Jammu",
  landHa: 0.02,
  crops: ["wheat"],
  irrigated: true,
  hasSoilCard: true,
};

function definition(id: string): SchemeDefinition {
  const found = SCHEME_DEFINITIONS.find((d) => d.id === id);
  if (!found) throw new Error(`no scheme ${id}`);
  return found;
}

/** Every declared answer key of a scheme set to `true`. */
function allAnswersTrue(def: SchemeDefinition): SchemeAnswers {
  const out: SchemeAnswers = {};
  for (const spec of def.rules) {
    for (const key of spec.answers ?? []) out[key] = true;
  }
  return out;
}

function allAnswersUnknown(def: SchemeDefinition): SchemeAnswers {
  const out: SchemeAnswers = {};
  for (const spec of def.rules) {
    for (const key of spec.answers ?? []) out[key] = null;
  }
  return out;
}

function verdictOf(id: string, answers: SchemeAnswers, profile: SchemeProfile = PROFILE): string {
  return matchScheme(definition(id), profile, answers).verdict;
}

function reasonKeys(id: string, answers: SchemeAnswers): string[] {
  return matchScheme(definition(id), PROFILE, answers).reasons.map((r) => r.key);
}

describe("dataset shape", () => {
  it("carries six schemes, each exactly once", () => {
    const ids = SCHEMES.map((s) => s.id);
    expect(ids).toEqual(["pmkisan", "pmfby", "kcc", "shc", "pmkusum-b", "hadp"]);
    expect(new Set(ids).size).toBe(6);
    expect(matchSchemes(PROFILE, {})).toHaveLength(6);
    expect(matchSchemes(PROFILE, {}).map((m) => m.schemeId)).toEqual(ids);
  });

  it("stamps every scheme with fetchedOn and verified", () => {
    for (const scheme of SCHEMES) {
      expect(scheme.fetchedOn).toBe("2026-11-24");
      expect(["official", "proxy", "official-linked", "secondary"]).toContain(scheme.verified);
      expect(scheme.summary.en.length).toBeGreaterThan(0);
      expect(scheme.summary.hi.length).toBeGreaterThan(0);
      expect(scheme.summary.doi.length).toBeGreaterThan(0);
      expect(scheme.benefit.length).toBeGreaterThan(0);
    }
    expect(SNAPSHOT_DATE).toBe("2026-11-24");
    expect(SCHEME_GAPS.length).toBeGreaterThan(0);
  });

  it("keeps reason keys unique within a scheme", () => {
    for (const def of SCHEME_DEFINITIONS) {
      const keys = matchScheme(def, PROFILE, {}).reasons.map((r) => r.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("reports fetchedOn on every match and is not stale at the snapshot date", () => {
    for (const match of matchSchemes(PROFILE, {})) {
      expect(match.fetchedOn).toBe(SNAPSHOT_DATE);
      expect(match.stale).toBe(false);
    }
    expect(isStale("2025-01-01")).toBe(true);
    expect(isStale("2026-07-01")).toBe(false);
  });

  it("never emits an entitlement sentence in the dataset", () => {
    const banned = /\b(eligible|entitled|approved|you will receive)\b/i;
    for (const scheme of SCHEMES) {
      const blob = [scheme.benefit, scheme.summary.en, ...scheme.documents, ...scheme.notes].join(" ");
      expect(banned.test(blob)).toBe(false);
    }
  });
});

describe("pm-kisan", () => {
  it("returns likely when every required rule passes", () => {
    expect(verdictOf("pmkisan", allAnswersTrue(definition("pmkisan")))).toBe("likely");
  });

  it("returns check when nothing is answered", () => {
    expect(verdictOf("pmkisan", {})).toBe("check");
    expect(verdictOf("pmkisan", allAnswersUnknown(definition("pmkisan")))).toBe("check");
  });

  it("returns unlikely for an income-tax payer", () => {
    const answers = { ...allAnswersTrue(definition("pmkisan")), noIncomeTax: false };
    const match = matchScheme(definition("pmkisan"), PROFILE, answers);
    expect(match.verdict).toBe("unlikely");
    expect(match.reasons.find((r) => r.key === "pmkisan.noIncomeTax")?.ok).toBe(false);
  });

  it("returns unlikely for a government employee and for an out-of-name holding", () => {
    const base = allAnswersTrue(definition("pmkisan"));
    expect(verdictOf("pmkisan", { ...base, noGovernmentEmployee: false, employeeMtsClassIvGroupDOnly: false })).toBe("unlikely");
    expect(verdictOf("pmkisan", { ...base, landInOwnName: false })).toBe("unlikely");
    expect(verdictOf("pmkisan", { ...base, noHighPension: false, pensionMtsClassIvGroupDOnly: false })).toBe("unlikely");
  });

  it("does not use plot area as proof of family ownership", () => {
    const answers = { ...allAnswersTrue(definition("pmkisan")), cultivableLandOwnedByFamily: null };
    expect(verdictOf("pmkisan", answers)).toBe("check");
    expect(verdictOf("pmkisan", { ...answers, cultivableLandOwnedByFamily: false })).toBe("unlikely");
    expect(verdictOf("pmkisan", allAnswersTrue(definition("pmkisan")), { ...PROFILE, landHa: 4 })).toBe("likely");
  });

  it("excludes elected office separately from constitutional posts", () => {
    expect(verdictOf("pmkisan", { ...allAnswersTrue(definition("pmkisan")), noElectedOffice: false })).toBe("unlikely");
  });

  it("honours MTS/Class IV/Group D employee and pension exceptions", () => {
    const base = allAnswersTrue(definition("pmkisan"));
    expect(verdictOf("pmkisan", { ...base, noGovernmentEmployee: false, employeeMtsClassIvGroupDOnly: true })).toBe("likely");
    expect(verdictOf("pmkisan", { ...base, noHighPension: false, pensionMtsClassIvGroupDOnly: true })).toBe("likely");
    expect(verdictOf("pmkisan", { ...base, noGovernmentEmployee: false, employeeMtsClassIvGroupDOnly: null })).toBe("check");
    expect(verdictOf("pmkisan", { ...base, noHighPension: false, pensionMtsClassIvGroupDOnly: null })).toBe("check");
  });

  it("requires e-KYC, bank and Aadhaar readiness without collecting identifiers", () => {
    for (const key of ["eKycComplete", "bankAccountReady", "aadhaarReady"]) {
      const answers = allAnswersTrue(definition("pmkisan"));
      delete answers[key];
      expect(verdictOf("pmkisan", answers), key).toBe("check");
      expect(verdictOf("pmkisan", { ...answers, [key]: false }), key).toBe("check");
    }
  });

  it("treats a single unknown exclusion as check, not unlikely", () => {
    const answers = { ...allAnswersTrue(definition("pmkisan")), noIncomeTax: null };
    expect(verdictOf("pmkisan", answers)).toBe("check");
  });
});

describe("pmfby", () => {
  it("never returns likely, even with every answer true", () => {
    const match = matchScheme(definition("pmfby"), PROFILE, allAnswersTrue(definition("pmfby")));
    expect(match.verdict).not.toBe("likely");
    expect(match.verdict).toBe("check");
    expect(match.reasons.map((r) => r.key)).toContain("stateGateUnverified");
    expect(match.reasons.map((r) => r.key)).toContain("pmfby.cutOffDatesUnread");
  });

  it("returns check with no answers", () => {
    expect(verdictOf("pmfby", {})).toBe("check");
  });

  it("returns unlikely when the crop is definitively not notified", () => {
    const answers = { ...allAnswersTrue(definition("pmfby")), notifiedCropForArea: false };
    expect(verdictOf("pmfby", answers)).toBe("unlikely");
  });

  it("keeps land records as a soft gap rather than a hard exclusion", () => {
    const answers = { ...allAnswersTrue(definition("pmfby")), landRecordsOrTenancyEvidence: false };
    expect(verdictOf("pmfby", answers)).toBe("check");
  });

  it("reports supporting rules as well as required ones", () => {
    const match = matchScheme(definition("pmfby"), PROFILE, {});
    expect(match.reasons.some((r) => r.weight === "supporting")).toBe(true);
    expect(match.reasons.find((r) => r.key === "pmfby.cropInSnapshot")?.ok).toBe(true);
  });
});

describe("pm-kusum component B", () => {
  it("returns unlikely for a grid-connected site", () => {
    const answers = { ...allAnswersTrue(definition("pmkusum-b")), offGridSite: false };
    const match = matchScheme(definition("pmkusum-b"), PROFILE, answers);
    expect(match.verdict).toBe("unlikely");
    expect(match.reasons.find((r) => r.key === "pmkusum.offGridSite")?.ok).toBe(false);
  });

  it("returns check for an off-grid site and reports the ended window", () => {
    const match = matchScheme(definition("pmkusum-b"), PROFILE, allAnswersTrue(definition("pmkusum-b")));
    expect(match.verdict).toBe("check");
    const windowRule = match.reasons.find((r) => r.key === "pmkusum.windowEndedMarch2026");
    expect(windowRule).toBeDefined();
    expect(windowRule?.weight).toBe("required");
    expect(windowRule?.ok).toBeNull();
    expect(match.reasons.map((r) => r.key)).toContain("stateGateUnverified");
  });
});

describe("soil health card", () => {
  it("returns check when the sampling cycle is unknown", () => {
    expect(verdictOf("shc", {})).toBe("check");
    expect(verdictOf("shc", { samplingCoversArea: null })).toBe("check");
  });

  it("does not require an existing card to obtain one when sampling is confirmed", () => {
    expect(verdictOf("shc", { samplingCoversArea: true })).toBe("likely");
    const noCard: SchemeProfile = { ...PROFILE, hasSoilCard: false };
    expect(verdictOf("shc", { samplingCoversArea: true }, noCard)).toBe("likely");
  });

  it("never returns unlikely on the two soft rules", () => {
    expect(verdictOf("shc", { samplingCoversArea: false })).toBe("check");
  });
});

describe("evaluation-date freshness", () => {
  it("keeps the 180-day boundary fresh and marks day 181 stale", () => {
    expect(isStale("2026-01-01", "2026-06-30")).toBe(false);
    expect(isStale("2026-01-01", "2026-07-01")).toBe(true);
    const def = { ...definition("pmkisan"), fetchedOn: "2026-01-01" };
    expect(matchScheme(def, PROFILE, {}, "2026-07-01").stale).toBe(true);
    expect(matchSchemes(PROFILE, {}, "2027-05-24").every((match) => match.stale)).toBe(true);
  });

  it("conservatively marks invalid or future snapshot dates stale", () => {
    expect(isStale("invalid", "2026-07-01")).toBe(true);
    expect(isStale("2026-02-30", "2026-07-01")).toBe(true);
    expect(isStale("2026-01-01", "invalid")).toBe(true);
    expect(isStale("2026-07-02", "2026-07-01")).toBe(true);
  });
});

describe("hadp", () => {
  it("returns check with project conditions unverified", () => {
    const match = matchScheme(definition("hadp"), PROFILE, allAnswersTrue(definition("hadp")));
    expect(match.verdict).toBe("check");
    expect(match.reasons.find((r) => r.key === "hadp.projectConditionsUnverified")?.ok).toBeNull();
  });

  it("reports the J&K applicant gate as satisfied for this profile", () => {
    // The profile type pins state to "J&K", so the failing branch is unreachable
    // through the public API by construction; check the rule itself instead.
    const def = definition("hadp");
    const rule = def.rules.find((r) => r.key === "hadp.jkFarmerOrAgriEntrepreneur");
    expect(rule).toBeDefined();
    expect(rule?.evaluate(PROFILE, {})).toBe(true);
  });
});

describe("kisan credit card", () => {
  it("accepts any one borrower class", () => {
    for (const key of ["ownerCultivator", "tenantOrSharecropper", "shgJlgMember"]) {
      const match = matchScheme(definition("kcc"), PROFILE, { [key]: true });
      expect(match.verdict).not.toBe("unlikely");
      expect(match.reasons.find((r) => r.key === "kcc.borrowerClass")?.ok).toBe(true);
    }
  });

  it("returns unlikely when all three classes are false", () => {
    const answers = { ownerCultivator: false, tenantOrSharecropper: false, shgJlgMember: false };
    expect(verdictOf("kcc", answers)).toBe("unlikely");
  });

  it("returns check when nothing is answered and surfaces the 2027 version note", () => {
    const match = matchScheme(definition("kcc"), PROFILE, {});
    expect(match.verdict).toBe("check");
    expect(match.reasons.find((r) => r.key === "kcc.directionsApplyFrom2027")?.ok).toBeNull();
    expect(match.notes.join(" ")).toContain("1 January 2027");
  });
});

describe("determinism and purity", () => {
  it("returns identical output for identical input", () => {
    const answers = { ...allAnswersTrue(definition("pmkisan")), noIncomeTax: false };
    const first = matchSchemes(PROFILE, answers);
    const second = matchSchemes(PROFILE, answers);
    expect(first).toEqual(second);
  });

  it("does not mutate the profile or the answers", () => {
    const profile: SchemeProfile = { ...PROFILE, crops: ["paddy"] };
    const answers: SchemeAnswers = { landInOwnName: true };
    const profileBefore = JSON.stringify(profile);
    const answersBefore = JSON.stringify(answers);
    matchSchemes(profile, answers);
    expect(JSON.stringify(profile)).toBe(profileBefore);
    expect(JSON.stringify(answers)).toBe(answersBefore);
  });

  it("gives every reason a boolean or null, never undefined", () => {
    for (const match of matchSchemes(PROFILE, {})) {
      for (const reason of match.reasons) {
        expect(reason.ok === true || reason.ok === false || reason.ok === null).toBe(true);
        expect(["required", "supporting"]).toContain(reason.weight);
        expect(["profile", "answer", "dataset"]).toContain(reason.kind);
      }
    }
  });

  it("prefixes answer-backed reason keys with the scheme id", () => {
    for (const def of SCHEME_DEFINITIONS) {
      // "pmkusum-b" is the dataset id; its i18n key family is "pmkusum.".
      const prefix = def.id.replace(/-b$/, "");
      for (const reason of matchScheme(def, PROFILE, {}).reasons) {
        if (reason.kind === "answer") expect(reason.key.startsWith(`${prefix}.`)).toBe(true);
      }
    }
  });
});

describe("reason key lookups used by the UI", () => {
  it("reports the exact pmkisan answer keys", () => {
    const keys = reasonKeys("pmkisan", {});
    expect(keys).toContain("pmkisan.landInOwnName");
    expect(keys).toContain("pmkisan.noIncomeTax");
    expect(keys).toContain("pmkisan.cultivableLandOwnedByFamily");
  });
});
