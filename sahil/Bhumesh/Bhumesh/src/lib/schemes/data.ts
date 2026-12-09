/**
 * Scheme readiness — curated dataset.
 *
 * SOURCE OF TRUTH: `docs/SCHEME_FACTS.md`, read on 24 November 2026. Every
 * figure below is quoted only where that document quotes a government source,
 * and carries the date of that source. Nothing here is projected, inferred or
 * translated into a promise of payment.
 *
 * Dogri copy is explicitly marked as a Hindi-based draft pending native-speaker
 * review; it is not claimed to be an approved Dogri translation.
 */

import type {
  Scheme,
  SchemeAnswers,
  SchemeDefinition,
  SchemeProfile,
  SchemeRuleSpec,
} from "./types";
import { withLocalizedCopy } from "./localized";

/** ISO date of the curated snapshot. Returned by the API as `snapshotDate`. */
export const SNAPSHOT_DATE = "2026-11-24";

export const SCHEME_DISCLAIMER =
  "Readiness checklist built from a dated snapshot of official text (24 November 2026). " +
  "It is not an eligibility determination, an approval or a promise of payment — only the " +
  "administering authority decides. Amounts are quoted only where a government source states them.";

/**
 * "Facts we could not verify" from SCHEME_FACTS.md, trimmed to one line each so
 * the UI can show which gates are still unchecked.
 */
export const SCHEME_GAPS: string[] = [
  "PMFBY — the district-wise notified crop list for Jammu (kharif 2025, rabi 2025-26) could not be read.",
   "PMFBY — J&K enrolment cut-off dates for 2025-26 were not readable; no current deadline is asserted.",
  "PM-KISAN — whether the J&K Aadhaar exemption still applies (the FAQ records it only until 31 March 2020).",
  "PM-KISAN — instalment release dates for 2025-26 are not fixed on the portal page read.",
  "KCC — the bank document list, Aadhaar requirement, interest-subvention rate and prompt-repayment incentive were not stated.",
  "KCC — the pre-2027 instructions that govern loans sanctioned during 2025-26 could not be read.",
  "Soil Health Card — how a farmer obtains a card, the document list and any Aadhaar requirement are unknown.",
  "PM-KUSUM — the J&K document list, the Component B manual, post-March-2026 application status and Aadhaar/bank requirements are unknown.",
   "PM-KUSUM — the UT's actual implementation/rate card was not read; the national J&K split is Centre 50%, State at least 30%, farmer at most 20%.",
  "HADP — project-level conditions, documents and application windows could not be read.",
  "Whether J&K procures mustard or rapeseed at MSP in Jammu district — no official procurement notification was read.",
  "The J&K agriculture department scheme index at apd.jk.gov.in — every linked guideline PDF returns 404.",
];

/* ------------------------------------------------------------------ helpers */

function answer(key: string): (profile: SchemeProfile, answers: SchemeAnswers) => boolean | null {
  return (_profile, answers) => answers[key] ?? null;
}

/**
 * OR over several answers. Any `true` satisfies the class; `false` only when
 * every one of them is a hard `false`; otherwise unknown.
 */
function anyAnswer(keys: string[]): (profile: SchemeProfile, answers: SchemeAnswers) => boolean | null {
  return (_profile, answers) => {
    const values = keys.map((key) => answers[key] ?? null);
    if (values.some((value) => value === true)) return true;
    if (values.every((value) => value === false)) return false;
    return null;
  };
}

/** A snapshot fact that was never read. Always unknown. */
const unread: (profile: SchemeProfile, answers: SchemeAnswers) => boolean | null = () => null;

/* ------------------------------------------------------------------- rules */

const PMKISAN_EXCLUSIONS = [
  "noConstitutionalPost",
  "noElectedOffice",
  "noIncomeTax",
  "noPractisingProfessional",
  "notInstitutionalLandholder",
];

const pmkisanRules: SchemeRuleSpec[] = [
  {
    key: "pmkisan.cultivableLandOwnedByFamily",
    weight: "required",
    kind: "answer",
    answers: ["cultivableLandOwnedByFamily"],
    failure: "hard",
    evaluate: answer("cultivableLandOwnedByFamily"),
  },
  {
    key: "pmkisan.landInOwnName",
    weight: "required",
    kind: "answer",
    answers: ["landInOwnName"],
    failure: "hard",
    evaluate: answer("landInOwnName"),
  },
  ...PMKISAN_EXCLUSIONS.map(
    (key): SchemeRuleSpec => ({
      key: `pmkisan.${key}`,
      weight: "required",
      kind: "answer",
      answers: [key],
      failure: "hard",
      evaluate: answer(key),
    }),
  ),
  ...[
    ["noGovernmentEmployee", "employeeMtsClassIvGroupDOnly"],
    ["noHighPension", "pensionMtsClassIvGroupDOnly"],
  ].map(([key, exception]): SchemeRuleSpec => ({
    key: `pmkisan.${key}`,
    weight: "required",
    kind: "answer",
    answers: [key, exception],
    failure: "hard",
    evaluate: (_profile, answers) => {
      // Only consult the exception after the family confirms the barred category.
      if (answers[key] === true) return true;
      if (answers[key] !== false) return null;
      return answers[exception] ?? null;
    },
  })),
  ...["eKycComplete", "bankAccountReady", "aadhaarReady"].map((key): SchemeRuleSpec => ({
    key: `pmkisan.${key}`,
    weight: "required",
    kind: "answer",
    answers: [key],
    failure: "soft",
    evaluate: answer(key),
  })),
];

const pmfbyRules: SchemeRuleSpec[] = [
  {
    key: "pmfby.notifiedCropForArea",
    weight: "required",
    kind: "answer",
    answers: ["notifiedCropForArea"],
    failure: "hard",
    evaluate: answer("notifiedCropForArea"),
  },
  {
    key: "pmfby.insurableInterest",
    weight: "required",
    kind: "answer",
    answers: ["insurableInterest"],
    failure: "hard",
    evaluate: answer("insurableInterest"),
  },
  {
    key: "pmfby.landRecordsOrTenancyEvidence",
    weight: "required",
    kind: "answer",
    answers: ["landRecordsOrTenancyEvidence"],
    failure: "soft",
    evaluate: answer("landRecordsOrTenancyEvidence"),
  },
  {
    key: "pmfby.aadhaarOrEnrolmentProofReady",
    weight: "required",
    kind: "answer",
    answers: ["aadhaarOrEnrolmentProofReady"],
    failure: "soft",
    evaluate: answer("aadhaarOrEnrolmentProofReady"),
  },
  {
    key: "pmfby.cutOffDatesUnread",
    weight: "required",
    kind: "dataset",
    failure: "hard",
    evaluate: unread,
  },
  {
    key: "pmfby.cropInSnapshot",
    weight: "supporting",
    kind: "profile",
    failure: "soft",
    evaluate: (profile) => profile.crops.length > 0,
  },
];

const kccBorrowerClasses = ["ownerCultivator", "tenantOrSharecropper", "shgJlgMember"];

const kccRules: SchemeRuleSpec[] = [
  {
    key: "kcc.bankKycReady",
    weight: "required",
    kind: "answer",
    answers: ["bankKycReady"],
    failure: "soft",
    evaluate: answer("bankKycReady"),
  },
  {
    key: "kcc.borrowerClass",
    weight: "required",
    kind: "answer",
    answers: kccBorrowerClasses,
    failure: "hard",
    evaluate: anyAnswer(kccBorrowerClasses),
  },
  {
    key: "kcc.ownerCultivator",
    weight: "supporting",
    kind: "answer",
    answers: ["ownerCultivator"],
    failure: "soft",
    evaluate: answer("ownerCultivator"),
  },
  {
    key: "kcc.tenantOrSharecropper",
    weight: "supporting",
    kind: "answer",
    answers: ["tenantOrSharecropper"],
    failure: "soft",
    evaluate: answer("tenantOrSharecropper"),
  },
  {
    key: "kcc.shgJlgMember",
    weight: "supporting",
    kind: "answer",
    answers: ["shgJlgMember"],
    failure: "soft",
    evaluate: answer("shgJlgMember"),
  },
  {
    key: "kcc.directionsApplyFrom2027",
    weight: "required",
    kind: "dataset",
    failure: "hard",
    evaluate: unread,
  },
];

const shcRules: SchemeRuleSpec[] = [
  {
    key: "shc.samplingCoversArea",
    weight: "required",
    kind: "answer",
    answers: ["samplingCoversArea"],
    failure: "soft",
    evaluate: answer("samplingCoversArea"),
  },
  {
    key: "shc.soilCardHeld",
    weight: "supporting",
    kind: "profile",
    failure: "soft",
    evaluate: (profile) => profile.hasSoilCard,
  },
];

const pmkusumRules: SchemeRuleSpec[] = [
  {
    key: "pmkusum.offGridSite",
    weight: "required",
    kind: "answer",
    answers: ["offGridSite"],
    failure: "hard",
    evaluate: answer("offGridSite"),
  },
  {
    key: "pmkusum.standalonePumpOrReplacement",
    weight: "required",
    kind: "answer",
    answers: ["standalonePumpOrReplacement"],
    failure: "hard",
    evaluate: answer("standalonePumpOrReplacement"),
  },
  {
    key: "pmkusum.statePortalRegistered",
    weight: "required",
    kind: "answer",
    answers: ["statePortalRegistered"],
    failure: "soft",
    evaluate: answer("statePortalRegistered"),
  },
  {
    key: "pmkusum.windowEndedMarch2026",
    weight: "required",
    kind: "dataset",
    failure: "hard",
    evaluate: unread,
  },
];

const hadpRules: SchemeRuleSpec[] = [
  {
    key: "hadp.jkFarmerOrAgriEntrepreneur",
    weight: "required",
    kind: "profile",
    failure: "hard",
    evaluate: (profile) => profile.state === "J&K",
  },
  {
    key: "hadp.portalRegistered",
    weight: "required",
    kind: "answer",
    answers: ["portalRegistered"],
    failure: "soft",
    evaluate: answer("portalRegistered"),
  },
  {
    key: "hadp.projectConditionsUnverified",
    weight: "required",
    kind: "dataset",
    failure: "hard",
    evaluate: unread,
  },
];

/* --------------------------------------------------------------- the schemes */

export const SCHEME_DEFINITIONS: SchemeDefinition[] = ([
  {
    id: "pmkisan",
    name: "PM-KISAN",
    authority:
      "Department of Agriculture & Farmers Welfare, Ministry of Agriculture & Farmers Welfare, Government of India",
    url: "https://pmkisan.gov.in",
    summary: {
      en: "₹6,000 a year in three instalments to landholding farmer families.",
      hi: "भूमिधारक किसान परिवारों को सालाना ₹6,000, तीन किस्तों में।",
      doi: "भूमिधारक किसान परिवारों को सालाना ₹6,000, तीन किस्तों में।",
    },
    benefit:
      "An income support of ₹6,000 per year in three equal instalments, transferred directly to the " +
      "beneficiary's bank account (pmkisan.gov.in, page last updated 20 June 2025).",
    documents: [
      "Aadhaar number",
      "Bank account number and IFSC",
      "Name, age, gender and category (SC/ST)",
      "Mobile number (advised, not mandatory)",
      "e-KYC completion for registered farmers (mandatory on the portal)",
    ],
    window: "continuous",
    windowNote:
      "Continuous — no deadline is published on the portal page read. Payments are made in three instalments a year; specific release dates are not fixed there.",
    stateGate: "not-required",
    stateGateNote:
      "National scheme; beneficiary families are identified by the State/UT. No J&K-specific gate was needed for this check.",
    verified: "proxy",
    fetchedOn: SNAPSHOT_DATE,
    deadline: null,
    notes: [
      "Land must be recorded in the applicant's own name; land held in a father's or forefather's name does not qualify, while land received by succession does.",
      "Tenant farmers and sharecroppers are outside the scheme: landholding is the sole criterion in the FAQ.",
      "An Aadhaar exemption for J&K is recorded only until 31 March 2020; whether a fresh exemption applies in 2025-26 was not verified.",
      "The portal requires e-KYC for registered farmers; CSC biometric, mobile and State-authorised routes are available. This checklist asks only readiness, never Aadhaar or bank identifiers.",
      "Employment and pension exclusions exempt MTS/Class IV/Group D categories. Former or present Ministers, MPs, MLAs, MLCs, Mayors and District Panchayat Chairpersons are excluded separately from constitutional post-holders.",
    ],
    rules: pmkisanRules,
  },
  {
    id: "pmfby",
    name: "PM Fasal Bima Yojana (PMFBY)",
    authority:
      "Department of Agriculture & Farmers Welfare (scheme owner); implemented through the J&K nodal department, empanelled insurers and the National Crop Insurance Portal",
    url: "https://pmfby.gov.in",
    summary: {
      en: "Crop insurance for notified crops; the farmer's premium is capped at 2% (kharif) or 1.5% (rabi) of the sum insured.",
      hi: "अधिसूचित फसलों के लिए फसल बीमा; किसान का प्रीमियम बीमित राशि का 2% (खरीफ) या 1.5% (रबी) तक सीमित।",
      doi: "अधिसूचित फसलों के लिए फसल बीमा; किसान का प्रीमियम बीमित राशि का 2% (खरीफ) या 1.5% (रबी) तक सीमित।",
    },
    benefit:
      "Crop insurance for notified crops against notified risks, with the farmer's premium capped at 2.0% of " +
      "the sum insured for kharif food and oilseed crops, 1.5% for rabi food and oilseed crops and 5% for " +
      "annual commercial or horticultural crops — or the actuarial rate, whichever is less — with the balance " +
      "subsidised with Centre:State sharing of 50:50, except Himalayan and North-Eastern states/UTs at 90:10 " +
      "(Operational Guidelines 2023, s.13.1.1; effective Kharif 2023 onwards; read 24 November 2026).",
    documents: [
      "Land records (Record of Rights) or Land Possession Certificate for non-loanee farmers",
      "Tenancy or contract evidence as defined in the UT notification, for sharecroppers and tenant farmers",
      "Enrolment through a bank, PACS, CSC, insurance intermediary or the portal",
      "Aadhaar, or proof of Aadhaar enrolment when Aadhaar is not yet issued (s.6.4.1–6.4.3)",
    ],
    window: "seasonal",
    windowNote:
      "Seasonal, not continuous: the applicable UT notification governs enrolment. The J&K cut-off dates for 2025-26 were not read; no open window or deadline is asserted.",
    stateGate: "unverified",
    stateGateNote:
      "PMFBY is implemented in the UT of J&K (verified on the UT Directorate of Agriculture page), but whether paddy, wheat and mustard are notified for Jammu district in kharif 2025 and rabi 2025-26 was not verified. No 'ready to apply' verdict is possible until that list is read.",
    verified: "official-linked",
    fetchedOn: SNAPSHOT_DATE,
    deadline: null,
    notes: [
      "Participation is voluntary for all farmers, including SAO/KCC loanee farmers, from Kharif 2020; current Operational Guidelines 2023 s.3.1.1.1 and s.3.1.2 retain this rule. The government-hosted revamped 2020 guidelines are historical corroboration, superseded by the 2023 version effective Kharif 2023 onwards; the retrieval date is 24 November 2026.",
      "Losses from war, nuclear risks, malicious damage and other preventable risks are excluded.",
      "A farmer whose crop is not notified for that season and area cannot be covered.",
      "Whether a bank account is mandatory at enrolment was not stated.",
      "Aadhaar is mandatory from Kharif 2017; farmers awaiting Aadhaar may enrol after Aadhaar enrolment with proof under notification 334 dated 8 February 2017 (s.6.4.1–6.4.3).",
      "The 2023 guidelines were discovered via pmfby.gov.in, but retrieved through r.jina.ai from pmfby.amnex.co.in, a non-government host. This is official-linked indirect retrieval, not an official-domain fetch.",
    ],
    rules: pmfbyRules,
  },
  {
    id: "kcc",
    name: "Kisan Credit Card (KCC)",
    authority:
      "Reserve Bank of India (Directions for commercial banks); sanctioned and serviced by commercial banks, cooperative banks and regional rural banks",
    url: "https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13522",
    summary: {
      en: "A bank cash-credit limit for crop cultivation, fixed per season against the Scale of Finance.",
      hi: "फसल खेती के लिए बैंक की नकद-साख सीमा, हर मौसम में स्केल ऑफ फाइनेंस के अनुसार।",
      doi: "फसल खेती के लिए बैंक की नकद-साख सीमा, हर मौसम में स्केल ऑफ फाइनेंस के अनुसार।",
    },
    benefit:
      "A revolving cash-credit facility for crop cultivation and allied activities; the per-season drawing limit is " +
      "the Scale of Finance for the crop multiplied by the area cultivated, plus 10% for post-harvest and household " +
      "needs, plus 20% for repairs, soil testing, advisory and technology services, plus applicable insurance " +
      "premiums, rounded to the nearest ₹1,000 (RBI KCC Directions 2026, s.11–13, dated 19 June 2026).",
    documents: [
      "KYC as required by the lending bank (the Directions do not specify the list)",
      "Land or tenancy proof as required by the bank (not specified in the Directions)",
    ],
    window: "continuous",
    windowNote:
      "Continuous — a farmer may apply at any time; the limit is fixed per crop season against the notified Scale of Finance.",
    stateGate: "not-required",
    stateGateNote:
      "National regulatory text, applied by the lending bank. No UT-specific gate was found in the Directions.",
    verified: "official",
    fetchedOn: SNAPSHOT_DATE,
    deadline: null,
    notes: [
      "Version note: the 2026 Directions are dated 19 June 2026 and apply to loans sanctioned from 1 January 2027. Loans sanctioned before that date continue under earlier instructions, which were not read for this snapshot — so any limit or collateral figure quoted from this document is a 2027-onward figure.",
      "Collateral and margin must be waived for agricultural loans up to ₹2 lakh per borrower, and banks may waive collateral up to ₹3 lakh where the loan is against hypothecation of crops or stock with tie-up recovery arrangements (s.23–25).",
      "Whether Aadhaar is mandatory was not stated in the Directions; ordinary bank KYC will apply.",
    ],
    rules: kccRules,
  },
  {
    id: "shc",
    name: "Soil Health Card Scheme",
    authority:
      "Department of Agriculture & Farmers Welfare, Ministry of Agriculture & Farmers Welfare, with State/UT agriculture departments",
    url: "https://soilhealth.dac.gov.in",
    summary: {
      en: "A card with 12 soil parameters and fertilizer recommendations for the farm.",
      hi: "खेत के लिए 12 मिट्टी मापदंडों और उर्वरक सिफारिशों वाला कार्ड।",
      doi: "खेत के लिए 12 मिट्टी मापदंडों और उर्वरक सिफारिशों वाला कार्ड।",
    },
    benefit:
      "A card reporting the status of 12 soil parameters — N, P, K, S, Zn, Fe, Cu, Mn, B, pH, EC and organic " +
      "carbon — together with fertilizer and soil-amendment recommendations for the farm (PIB, 18 February 2025).",
    documents: [],
    window: "continuous",
    windowNote:
      "Continuous and cyclical — tied to the State's sampling cycle rather than a farmer deadline. Samples are taken generally twice a year, after the rabi and kharif harvests or when no crop is standing.",
    stateGate: "not-required",
    stateGateNote:
      "National scheme delivered through State/UT agriculture departments. No land-size, income or category condition is published in the material read.",
    verified: "official",
    fetchedOn: SNAPSHOT_DATE,
    deadline: null,
    notes: [
      "No document list was found in the sources read.",
      "Whether a farmer must apply or is sampled by the department was not stated.",
      "Whether the farm lies in an area covered by the current sampling cycle is unknown until the department confirms it.",
    ],
    rules: shcRules,
  },
  {
    id: "pmkusum-b",
    name: "PM-KUSUM Component B (standalone solar pump)",
    authority:
      "Ministry of New and Renewable Energy (scheme owner); in J&K the nodal agency is JAKEDA, Department of Science & Technology",
    url: "https://pmkusum.jk.gov.in/JK/landing.html",
    summary: {
      en: "Central and State support for a standalone solar irrigation pump in an off-grid area.",
      hi: "ऑफ-ग्रिड क्षेत्र में स्वतंत्र सौर सिंचाई पंप के लिए केंद्र और राज्य की सहायता।",
      doi: "ऑफ-ग्रिड क्षेत्र में स्वतंत्र सौर सिंचाई पंप के लिए केंद्र और राज्य की सहायता।",
    },
    benefit:
      "For J&K, central financial assistance is 50% of the benchmark or tender cost, whichever is lower, " +
      "with State subsidy at least 30% and the farmer contribution at most 20% " +
      "(MNRE consolidated guidelines, s.5.3.1.1(ii), printed page 9; read 24 November 2026). " +
      "The general 30:30:40 split must not be combined with the J&K 50% central share.",
    documents: [],
    window: "closedCheck",
    windowNote:
      "The scheme was extended till March 2026 (s.1.2). Whether Component B accepts applications afterwards is unknown; verify the current window with JAKEDA.",
    stateGate: "unverified",
    stateGateNote:
      "The national guidelines specify the J&K 50:at-least-30:at-most-20 split, but the UT's actual implementation, subsidy availability and rate card were not read. The UT gate remains unknown.",
    verified: "proxy",
    fetchedOn: SNAPSHOT_DATE,
    deadline: "March 2026",
    notes: [
      "The site must be in an off-grid area where grid supply is not available; a grid-connected area is outside Component B by definition.",
      "Priority — not a bar — is given to small and marginal farmers and to farmers using micro-irrigation.",
      "Pump capacity above 7.5 HP is allowed but central assistance is capped at the 7.5 HP rate; in J&K assistance is available up to 15 HP, restricted to 10% of total installations.",
      "The J&K document list and the Component B user manual could not be read.",
      "Separate central-only route without State subsidy: J&K central assistance 50%, farmer contribution 50%. This is not the State-supported 50:30:20 route.",
      "The consolidated guidelines subsume earlier amendments (s.3). MNRE publication metadata is 4 August 2025, not a separately established issue date.",
    ],
    rules: pmkusumRules,
  },
  {
    id: "hadp",
    name: "Holistic Agriculture Development Programme (HADP)",
    authority:
      "Agriculture Production Department, Government of Jammu & Kashmir (UT)",
    url: "https://hadp.jk.gov.in",
    summary: {
      en: "J&K's umbrella programme of 29 projects for farm incentives, infrastructure, skills and market linkage.",
      hi: "खेती प्रोत्साहन, ढाँचे, कौशल और बाज़ार जुड़ाव के लिए जम्मू-कश्मीर का 29 परियोजनाओं वाला कार्यक्रम।",
      doi: "खेती प्रोत्साहन, ढाँचे, कौशल और बाज़ार जुड़ाव के लिए जम्मू-कश्मीर का 29 परियोजनाओं वाला कार्यक्रम।",
    },
    benefit:
      "A UT programme of 29 integrated projects and 171+ schemes and activities delivering financial incentives, " +
      "infrastructure support, skilling and market linkage, with a stated five-year horizon; project outlays were " +
      "sanctioned through the UT Level Apex Committee report dated 23 December 2023.",
    documents: [],
    window: "continuous",
    windowNote:
      "Continuous registration on the portal. Project-wise application windows were not read.",
    stateGate: "verified",
    stateGateNote:
      "A J&K UT programme administered by the Agriculture Production Department; the portal is official.",
    verified: "secondary",
    fetchedOn: SNAPSHOT_DATE,
    deadline: null,
    notes: [
      "Registration on the HADP portal is required before any project application.",
      "Project-level conditions, documents and windows are unknown: the implementation-guidelines PDF could not be text-extracted.",
      "The sanctioned project list was read from a copy hosted by SKUAST-Jammu, not the department's own domain, so the project and outlay detail is secondary evidence.",
      "Crop-relevant projects named in the list: No. 1 seed and seed multiplication, No. 9 farm mechanisation, No. 11 promotion of oilseeds, No. 19 soil and land resource information and soil health management — the conditions for each project are unverified.",
    ],
    rules: hadpRules,
  },
] satisfies SchemeDefinition[]).map(withLocalizedCopy);

/** Public dataset entries (rules stripped — they carry functions). */
export const SCHEMES: Scheme[] = SCHEME_DEFINITIONS.map((definition) => {
  const { rules: _rules, ...scheme } = definition;
  void _rules;
  return scheme;
});
