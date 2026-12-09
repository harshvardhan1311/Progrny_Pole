# Scheme and ledger correction audit — 24 November 2026

This is a focused factual/logic correction audit based on an independently verified review supplied to the implementation agent. It is **not** a claim that the whole product, every unchanged source, current local eligibility, or an application window has been verified. No redundant source research was performed in this fix round. The dated readiness snapshot is not an entitlement engine.

## Source corrections

| Area | Superseded/incorrect claim | Correction and supplied evidence |
|---|---|---|
| PMFBY participation | Loanee cover compulsory | Voluntary for **all**, including SAO/KCC loanees: Operational Guidelines 2023 s.3.1.1.1/3.1.2, effective Kharif 2023 onwards; foreword notes voluntary-all from 2020. Government-hosted revamped 2020 version corroborates Kharif 2020 change. |
| PMFBY subsidy | Centre and State always share equally | 2023 s.13.1.1: 50:50 except Himalayan and North-Eastern states/UTs at **90:10**. This is government subsidy sharing, not the farmer premium cap. |
| PMFBY identity | Aadhaar merely preferred | 2023 s.6.4.1: mandatory from Kharif 2017; s.6.4.2 permits those awaiting Aadhaar after enrolment with proof under notification 334 dated 8 February 2017; s.6.4.3 agencies take Aadhaar/enrolment number. App asks only readiness. |
| PM-KUSUM J&K | Combine 50% CFA with general farmer share up to 40% | Consolidated s.5.3.1.1(ii), printed page 9: J&K **50% CFA + State ≥30% + farmer ≤20%** of benchmark/tender cost, whichever lower. General 30:30:40 is separate. Without State subsidy, separate J&K central-only **50:50** route. |
| PM-KISAN exclusions | Missing elected categories; blanket employee/pension bars | Homepage specifies former/present Minister, MP, MLA, MLC, Mayor, District Panchayat Chairperson separately from constitutional posts. Govt/PSE/autonomous/regular local-body employee and monthly pension ≥₹10,000 bars have **MTS/Class IV/Group D exceptions**. |
| PM-KISAN readiness | Favorable old answers enough without e-KYC | Homepage requires e-KYC for registered farmers; official CSC biometric/mobile/State-authorised options exist. Missing e-KYC, Aadhaar and bank readiness remain soft required gaps. Plot area is not ownership proof; ownership/name answers are essential, with no invented 2 ha limit. |

### Exact provenance and dates

All supplied correction readings were dated **24 November 2026**.

- **PMFBY official discovery:** https://pmfby.gov.in . Current document: https://pmfby.amnex.co.in/pmfby/pdf/operational_guidelines_pmfby.pdf . Text retrieval: https://r.jina.ai/https://pmfby.amnex.co.in/pmfby/pdf/operational_guidelines_pmfby.pdf . The PDF host is **non-government**, despite the official discovery link. Dataset `verified: "official-linked"` means this disclosed indirect provenance, **not** a government-domain/proxy fetch. Document version 2023; effective Kharif 2023 onwards; separate issue date not established.
- **PMFBY government-hosted corroboration:** https://pmfby.gov.in/pdf/Revamped%20Operational%20Guidelines_17th%20August%202020.pdf . Effective Kharif 2020; filename includes 17 August 2020. This is historical corroboration, **superseded by the 2023 version effective Kharif 2023 onwards**, not a 2026-effective document. The older `Revised_Operational_Guidelines.pdf` is separately historic/superseded; its participation/login wording is not evidence of current enrolment requirements.
- **PM-KUSUM official-domain source:** https://mnre.gov.in/static/uploads/2025/08/ec489eee69a412c6bebfcfdb38296ed1.pdf . Proxy: https://r.jina.ai/https://mnre.gov.in/static/uploads/2025/08/ec489eee69a412c6bebfcfdb38296ed1.pdf . `verified: "proxy"` means official-domain content retrieved indirectly. Section 3 consolidates earlier amendments. Publication metadata **4 August 2025** is not a separately established issue date. Section 1.2 extension ends **March 2026**; post-window status remains unknown.
- **PM-KISAN official-domain source:** https://pmkisan.gov.in . Proxy: https://r.jina.ai/https://pmkisan.gov.in . Page last updated **20 June 2025**, distinct from the correction retrieval date. The historic J&K Aadhaar exemption until 31 March 2020 does not establish a later exemption.

Jammu notified crops and J&K enrolment cut-offs remain unknown. The PM-KUSUM national split does not establish actual UT implementation, subsidy availability or rate card. No open local window is invented. Existing verified MSP numerical values/dates were not edited.

## Readiness and API integration contract

`GET /api/schemes` now adds `questions`, a JSON-serializable array from `src/lib/schemes/questions.ts`:

```ts
{ schemeId: string, key: string,
  label: { en: string, hi: string, doi: string },
  hint?: { en: string, hi: string, doi: string } }
```

Filter by `schemeId`. `key` is the **raw POST answer key**, not a reason key. Every unique `rules[].answers` key has exactly one question per scheme, including keys shared by KCC's OR rule and supporting reasons. Label propositions are literal: **Yes = true, No = false, Unknown = null**; default every answer to unknown. Do not add ID/account fields. Registry and GET payload contain no evaluator functions or client-store import.

Answer-key inventory:

- `pmkisan`: `cultivableLandOwnedByFamily`, `landInOwnName`, `notInstitutionalLandholder`, `noConstitutionalPost`, `noElectedOffice`, `noGovernmentEmployee`, `employeeMtsClassIvGroupDOnly`, `noHighPension`, `pensionMtsClassIvGroupDOnly`, `noIncomeTax`, `noPractisingProfessional`, `eKycComplete`, `bankAccountReady`, `aadhaarReady`.
- `pmfby`: `notifiedCropForArea`, `insurableInterest`, `landRecordsOrTenancyEvidence`, `aadhaarOrEnrolmentProofReady`.
- `kcc`: `ownerCultivator`, `tenantOrSharecropper`, `shgJlgMember`, `bankKycReady`.
- `shc`: `samplingCoversArea`.
- `pmkusum-b`: `offGridSite`, `standalonePumpOrReplacement`, `statePortalRegistered`.
- `hadp`: `portalRegistered`.

Employee/pension rule semantics: a `no... = true` passes independently of the exception question; `no... = false` evaluates its associated `...MtsClassIvGroupDOnly` answer. Exception true passes, false fails hard, null/missing remains check. If the primary answer is unknown, an exception answer alone does not prove the family condition. An exception question means **all affected family members** are exempt, not merely one.

SHC existing `soilCardHeld` is supporting information, not a required rule. Confirmed sampling coverage can produce `likely` with no card. Unknown regional/project/window rules remain `check` unless a required hard exclusion is false; hard-failure precedence is preserved.

`Scheme` retains English fields and adds optional `localizedBenefit`, `localizedDocuments` (array of localized items), `localizedWindowNote`, `localizedGateNote`, `localizedNotes` (array of localized items). All current entries supply `en`, `hi`, `doi`. Hindi is draft substantive copy. **Every Dogri field is explicitly labelled a Hindi-based draft pending native-speaker review, not an approved Dogri translation.** Localized English values mirror compatibility fields. UI should consume these fields, not import rule definitions.

`POST /api/schemes` captures server UTC `evaluationDate` at request time, returns it, and passes it to `matchSchemes(profile, answers, evaluationDate)`. `matchScheme` takes the same optional explicit date after answers. Offline default remains the fixed snapshot date for backward compatibility and purity; tests inject explicit dates. Age **≤180 days** is fresh, **>180** stale; malformed/impossible dates and future snapshot dates are conservatively stale. Freshness does not invent eligibility or open a gate.

## Ledger corrections and limits

Latest yield selection requires **same plot and same crop**. No compatible yield means `yieldTHa`, `yieldSeasonId`, `yieldCrop`, `yieldSeason` and revenue are null, even if another crop has recorded yield. `yieldSeason` supplies `{id, sowingDate, harvestDate}` (harvest null if absent). This prevents wheat yield being valued at mustard MSP after rotation.

Revenue remains a last-compatible-record arithmetic illustration using selected plot area and **2025-26 demo crop-year MSP**, not current yield, actual realised revenue, live mandi price or promised procurement. `mspSeason`/`mspCropYear` and notes disclose the timeframe.

`buildSeasonLedger` accepts optional `waterTotals: {count, litres}`; it takes precedence over optional `waterEvents` fallback and is never added twice. `/api/market` now consumes the backend's `waterTotalsForNode(nodeId)`, sums distinct plot node IDs, and has no first-1000-global-events cap. It preserves command/expiry reconciliation before the aggregate. `waterWindow` says all recorded store history, **not** the yield season. Volumes are recorded/proxy estimated/virtual quantities, not measured irrigation. No carbon or input-cost estimate is invented.

Regression tests cover crop rotation, selection of compatible older yield, missing yield/null metadata, aggregate precedence and distinct-node route aggregation; scheme tests cover missing readiness, exception branches, elected exclusion, ownership, SHC, injected freshness/invalid dates, registry completeness and locales. Verification results are reported by the implementation agent, not implied as a product-wide certification here.
