# BHUMESH feature contracts (implementation source of truth)

This file is the shared contract for the farmer-product build. Backend and UI must
agree on these names and shapes. It is a working document, not user-facing copy.

## 1. Languages

```ts
export type Lang = "en" | "hi" | "doi";
```

- `en` English, `hi` Hindi (Devanagari), `doi` Dogri (Devanagari).
- Persist the choice in `localStorage` key `bhumesh.lang`; default `hi`.
- All critical UI text comes from a dictionary, never from runtime translation.
- Missing keys fall back to English and log a development warning.
- Numbers, units, scheme names and official URLs are not translated.
- Speech: `en-IN` for English, `hi-IN` for Hindi. Dogri has no dependable TTS
  voice: speak the Hindi text and say so in the UI. Never claim Dogri TTS.

```ts
// src/lib/i18n/index.ts
export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string;
export function speechLang(lang: Lang): "en-IN" | "hi-IN";
export const LANGS: { id: Lang; label: string; native: string }[];
```

## 2. Deterrence (animal guard)

Emulated actuation. No PIR, siren or strobe hardware is connected.

```ts
export interface DeterrenceState {
  nodeId: number;
  siren: boolean;
  strobe: boolean;
  until: number | null;        // epoch ms
  pattern: string | null;      // e.g. "P3 · 2.1 Hz flash · 3-tone sweep"
  mode: "manual" | "auto";
  autoArmed: boolean;          // stored intent only; no PIR is wired
  updatedAt: number;
}

export interface DeterrenceEvent {
  id: string;
  nodeId: number;
  timestamp: number;
  seconds: number;
  siren: boolean;
  strobe: boolean;
  pattern: string;
  trigger: "manual" | "auto-sim";
  outcome: "pending" | "stopped" | "expired" | "animal-left-sim";
  note?: string;
}
```

`GET /api/deterrence?node=1` →

```ts
{ ok: true, state: DeterrenceState, events: DeterrenceEvent[], batteryCostPct: number }
```

`POST /api/deterrence`

```ts
{ nodeId: number, action: "start" | "stop" | "auto" | "detect-sim",
  siren?: boolean, strobe?: boolean, seconds?: number, autoArmed?: boolean }
```

- `start`: at least one of `siren`/`strobe` must be true; `seconds` 1–300.
- `detect-sim`: labelled simulated PIR detection; starts a 20 s siren+strobe
  event with `trigger: "auto-sim"` and `outcome: "animal-left-sim"` after expiry.
- `stop`: clears output, marks the open event `stopped`.
- `auto`: stores `autoArmed`; returns state. No timer, no fake detection.
- Validation: reject unknown node, bad booleans, seconds out of range, and
  empty start. 400 for shape, 404 for unknown node.
- `FLAG_STROBE = 1 << 5` is added to the frame flags byte; `FLAG_SIREN` remains
  bit 4. `flags` validation becomes 0–63.
- Battery cost is an **estimate** from a documented constant, never a measurement.

## 3. Scheme readiness matcher

Not an eligibility engine and not live scheme text. Curated rules over a dated
snapshot; every match says only the authority decides.

```ts
export interface SchemeProfile {
  state: "J&K";
  district: string;
  landHa: number;
  crops: Crop[];
  farmerId: boolean;
  bankAccount: boolean;
  aadhaar: boolean;
  age: number;
  category: "small" | "marginal" | "other";
  irrigated: boolean;
  hasSoilCard: boolean;
}

export interface SchemeRule {
  key: string;                 // stable i18n key suffix
  ok: boolean;
  weight: "required" | "supporting";
}

export interface SchemeMatch {
  schemeId: string;
  verdict: "likely" | "check" | "unlikely";
  reasons: SchemeRule[];
  documents: string[];
  deadline: string | null;
  url: string;
  fetchedOn: string;           // ISO date of the curated snapshot
  stale: boolean;              // older than one season
}

export interface Scheme {
  id: string;
  name: string;
  nameHi: string;
  nameDo: string;
  authority: string;
  url: string;
  summary: { en: string; hi: string; doi: string };
  benefit: { en: string; hi: string; doi: string };
  documents: { en: string; hi: string; doi: string }[];
  fetchedOn: string;
  deadline: string | null;
}
```

`GET /api/schemes?plotId=plot-c` →

```ts
{ ok: true, profile: SchemeProfile, matches: SchemeMatch[], schemes: Scheme[],
  disclaimer: string, snapshotDate: string }
```

- Rules use only the shared profile: no Aadhaar number, land-record ID or bank
  detail is stored or transmitted.
- `likely` = all required rules pass. `check` = one required rule unknown/fails
  softly. `unlikely` = a hard rule fails (e.g. land holding above the limit).
- The UI must show the reason checklist, documents, official link and the
  disclaimer. Never render "you are eligible" or "you will receive ₹X".

## 4. Market and season ledger

```ts
export interface MspRow {
  crop: Crop;
  mspPerQuintal: number;
  season: string;              // e.g. "2025-26"
  announcedOn: string;
  source: string;
  url: string;
}

export interface MandiRow {
  mandi: string;
  crop: Crop;
  modalPerQuintal: number;
  date: string;
  source: "illustrative";
  note: string;
}

export interface SeasonLedger {
  plotId: string;
  crop: Crop;
  areaHa: number;
  waterM3: number;
  rainfallMm: number;
  irrigationEvents: number;
  estimatedInputCost: number;
  estimatedRevenueAtMsp: number;
  yieldTHa: number | null;
  carbon: { status: "not-estimated"; note: string };
  notes: string[];
}
```

`GET /api/market?plotId=plot-a` →

```ts
{ ok: true, msp: MspRow[], mandi: MandiRow[], ledger: SeasonLedger, disclaimer: string }
```

- MSP rows are official and dated. Mandi rows are explicitly illustrative and
  labelled "not live" unless a real fetch is added later.
- Revenue is `yield × area × MSP`, labelled an estimate, not a price forecast.
- Carbon is **not** estimated in this prototype. Do not invent IPCC numbers.

## 5. Ask / voice-first advice

Client-side, deterministic, no LLM. It answers only from the snapshot and the
scheme/market payload.

```ts
export interface AskAnswer {
  text: string;
  source: string;              // e.g. "FAO-56 water balance · this plot"
  confidence: "high" | "low";
  intent: "water" | "disease" | "scheme" | "spray" | "market" | "guard" | "unknown";
  action?: { label: string; href: string };
}
```

- Unknown or ambiguous question → `confidence: "low"`, honest "I don't know",
  and an expert/ask-for-help action. Never guess.
- Hindi/Dogri keyword sets are curated; Dogri answers use the Dogri dictionary.
- Speech recognition is optional and uses the browser API; if unavailable, show
  the text input. Never claim Bhashini or Dogri ASR.

## 6. Farmer app information architecture

Bottom navigation, five tabs, mobile-first:

1. **Today** — weather, single most important action, water decision, alert
   ribbon, spray window, listen button, plot switcher.
2. **Water** — storage vs MAD, 7-day ET0/rain, recommendation, emulated valve
   start/stop with confirmation, water history.
3. **Crop** — leaf capture/gallery, result with confidence and abstain state,
   disease guide, spray window, fertiliser/soil-card plan, stage timeline.
4. **Guard** — siren/strobe/both remote, duration presets, pattern, auto-arm
   (emulated), live countdown, event log, battery estimate, honesty note.
5. **More** — alerts, schemes, market, ledger, expert, language, about/honesty.

Operator console adds **Guard** and **Schemes** views, and puts market/ledger
inside **Identity**. Navigation is grouped: Monitor, Decisions, Records.

## 7. Honesty rules (non-negotiable)

- Three poles are software twins; zero ESP32s connected; no firmware shipped.
- Valve, siren, strobe and PIR are emulated commands over the real codec/store.
- Weather is a deterministic demo profile; NDVI/soil are seeded.
- The leaf model is paddy-only, in-distribution accuracy, not field accuracy.
- Scheme results are readiness checks; only the authority decides.
- Mandi rows are illustrative unless a live source is added and labelled.
- Every simulated or emulated surface carries a SIM / EMULATED chip near it.
