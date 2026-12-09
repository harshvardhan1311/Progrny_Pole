# BHUMESH farmer product — proposed design

24 November 2026. Status: proposed, awaiting approval. This is a design document,
not a claim that the screens have been implemented. See the
[coverage audit](PROJECT_COVERAGE_AUDIT.md) and
[feature contracts](FEATURE_CONTRACTS.md).

## Intent and constraints

Give a Jammu farmer a usable field companion: what needs attention, why, what can
be done, and what actually happened. The same product must be comfortable on a
phone outdoors and on a desktop. English, Hindi and Dogri cover complete flows,
including errors, confirmations, dates, guidance and accessible control labels.

Maintain the existing Next/React stack and verified model/codec baseline. Buy no
hardware. All three current poles remain software twins. Do not confuse a
gateway acknowledgement with a physical valve/siren acknowledgement.

## Approaches considered

1. **Restyle the existing farmer card list.** Fast, but retains its narrow mobile
   shell and incomplete task coverage. Not sufficient for this request.
2. **Rebuild the whole platform as a new application.** Visually flexible but
   risks the verified packet, ML and expert loops without a clear benefit.
3. **Recommended: new farmer product over existing services, with shared design
   primitives and targeted operator polish.** Covers complete farmer workflows
   while retaining domain arithmetic and fixing its exposed inconsistencies.

## Design direction: field service, not decorative dashboard

Use a light mineral surface, ink/slate text, green for actions and restrained
amber/red for attention. Do not decorate the screen with grain, decorative maps,
tracked uppercase microcopy, oversized serif greetings or identical cards.
Retain the BHUMESH identity, but let readability and task hierarchy do the work.

The memorable element is the **field action strip**: a short action, its reason,
the selected field and a single next step. A labelled root-zone gauge and the
Guard remote are practical instruments, not ornaments.

### Token system

| Role | Proposed value |
|---|---|
| App canvas | `#F3F6F5` |
| Content surface | `#FFFFFF` |
| Primary text | `#142C28` |
| Secondary text | `#465D56` |
| Main action | `#236349` |
| Soft active/positive surface | `#E8F2EC` |
| Attention foreground/surface | `#754B10` / `#FFF4DA` |
| Danger foreground/surface | `#9B302C` / `#FFF0EE` |
| Divider | `#D6E0DC` |

These are candidate tokens, not a claim of verified contrast. Test every used
pair: normal text ≥4.5:1, large text and meaningful controls ≥3:1. Never use colour
alone to distinguish a model rejection, active output or data source.

- Spacing: 4, 8, 12, 16, 24, 32, 48 px; mobile gutter 16 px, tablet 24 px.
- Radius: 6 px inputs, 10 px action surfaces, 14 px primary task panel. Sheets
  have 18 px top corners. No one-radius-for-everything treatment.
- Borders: 1 px dividers/control boundaries. Shadows only for elevated sheets
  and navigation, not every content block.
- Main title 28/36 px; section heading 20/28; body/action 16/24; secondary 14/22;
  source caption 12/18. No critical 9–11 px text.
- Farmer UI uses the existing sans family for Latin plus a packaged,
  licensed Devanagari fallback. Hindi/Dogri line height is 1.65 with normal
  letter spacing. Brand serif is confined to the wordmark, not data or actions.
- Numbers use tabular figures. Mono is for technical packet IDs, not general
  labels. Units always accompany quantities.
- Icons: consistent 20/24 px stroke set with text labels. No emoji controls,
  decorative icon tiles or unexplained symbols.

## Navigation and layout

Five main destinations: **Today, Water, Crop, Guard, More**. Alerts, schemes,
market, field history, help and settings are discoverable inside More; urgent
alerts also appear on Today. A visible “All services” list prevents hidden
features from depending on a hamburger menu.

On 360–430 px phones, bottom navigation respects safe-area insets and the main
content reserves its full height. Targets are at least 48 px; no swipe-only
actions. On ≥1024 px desktops, use a labelled left navigation and a real
two-column workspace up to 1280 px, not a 520 px phone page surrounded by space.

Top bar: BHUMESH, selected demo farmer/field, compact language control. Field
selection opens a list with farmer, crop, area and data-source label. Preserve
the selected field and language across navigation/reload where storage works;
private browsing/storage failures must not crash the page.

### Today

```text
BHUMESH              Rekha / Plot A       हिन्दी
Field data: simulated              Updated 8 s ago

Your field today                         24 Nov
[short weather summary + 3-day outlook, labelled demo]

Water is below the field's action threshold
41 mm stored / 45 mm threshold
[review irrigation]                 [listen]

Attention
  nearby watch / uncertain leaf / device unavailable
  show the action and age, not a mysterious score

Next field jobs
  irrigation   | inspect crop | weather window
Field notes / last activity

Today       Water       Crop       Guard       More
```

One recommendation leads. Do not show “Everything is healthy” when the crop
has no diagnosis. No live weather badge on a deterministic profile. Listener
reads the selected language's substantive text and source/limitation.

### Water

```text
Water                                      Plot A
[root-zone storage gauge + labelled action threshold]
41 mm stored     45 mm threshold     4 mm deficit

Recommended application [simulation]
Net / gross quantity, flow, efficiency, duration
[review and start]              [Stop when active]

7-day ET0 / rain chart + accessible text/table
Application history: scheduled / estimated applied / stopped
Warnings and input provenance
```

No action copy claims actual pumping. Confirm sheet shows the field, output
type, requested duration, estimated quantity and **emulated** status. Manual
duration and quantity must agree. On Stop, do not credit the remaining duration
as delivered water. Unknown/stale field data blocks new starts; Stop remains
available and its actual gateway result is displayed.

### Crop and leaf result

```text
Crop                          Paddy / Plot C
Stage timeline + sowing date and variety
[check a leaf]          [saved cases]

Photo: choose gallery / open camera
Crop support, permission, lighting and privacy explanation
[run diagnosis]

Result: accepted / uncertain / not a leaf
Photo + translated disease label
Tentative ranking, confidence, actual rejection reason
Original stays here; thumbnail saved for review
[retake] [retry saving when needed] [expert case]

Disease guide       Soil card       Nutrient plan
Spray conditions: suitable weather ≠ need to spray
```

Unsupported wheat/mustard inputs are clearly restricted, not assigned rice
labels. Quality heuristics guide retakes; they are not a trained disease model.
Explainability says **occlusion sensitivity**, with cancellation and progress
for the extra forward passes. Never label it Grad-CAM or proof of diagnosis.

Fertiliser stages are crop-specific and quantities carry indicative/source
warnings. Do not give unverified pesticide or amendment dosage instructions.
Sticky-trap observations and variety records are reachable here, with the
absence of a validated detector/ranker stated honestly.

### Guard remote

```text
Animal guard                           Pole A1
Emulated · no siren, strobe or PIR connected
State confirmed at gateway: off / active / unknown

Duration       [10 s] [20 s] [30 s] [60 s]
[Siren]           [Strobe]
[Activate both]    [Stop outputs — always visible]
Time remaining / pattern / last acknowledged command

Automatic mode: simulated, requires explicit arming
[simulate a motion event] — never silently fabricate one

History: manual / simulated trigger, output and termination
Animal outcome: unknown / manually observed / simulated
Deterrence effectiveness has not been measured
```

Starting requires explicit intent. Stop never requires a confirmation. Failed
requests say “Not confirmed”, not “Active”. Backend expiry is authoritative
after reload/tab suspension. Double taps and retries are idempotent. Offline
commands are not queued for later execution. Switching fields cannot transfer
an active command to another pole.

Do not flash the browser screen or play unsolicited alarms. A calm state
indicator substitutes for a strobe preview; no photosensitive animation.
Real battery drain is unknown without hardware specifications and measurement.

### More, alerts, schemes and records

```text
More
Alerts & field watch          [count / freshness]
Government schemes           [readiness, not entitlement]
Market & MSP                 [date / live status]
Season ledger                [water / inputs / yield]
Ask for help                 [source / case tracking]
Field identity & soil card
Language / privacy / prototype capabilities
```

**Alerts:** source evidence versus recipient watch, affected field, time, what to
inspect, wind/weather source and uncertainty. No exposure confirmation from
geometric overlap alone. A local “Read” action is not a global alarm dismissal.

**Scheme list:** scheme name, broad purpose, fetched/verified date, “Ready to
check / Needs information / Not applicable on stated criteria”. Every detail
has criteria, unknown answers, documents, current-window status and official
link. No invented age, Aadhaar/KYC readiness, exclusions or deadlines.

**Scheme detail sheet:** farmer-controlled yes/no/unknown inputs; no identifiers
or bank account numbers; local-session preference by default. Document checklist
marks preparation, not verified eligibility. External portals open with a clear
handoff; do not collect credentials or submit applications.

**Market:** distinguish dated MSP from current market price. If live price is
unavailable, show that state and an official link rather than plausible figures.
Revenue arithmetic states crop/grade/season, t→q conversion and assumptions.

**Ledger:** dates and source per entry; never add net and gross as two deliveries
or mix synthetic seasons with measured events. Carbon remains “Not estimated”
unless an auditable method and inputs are actually implemented.

**Help:** deterministic answers tied to field data/source; ambiguous questions
decline rather than guess. Tracked expert referral exists only after successful
persistence. No claim of a staffed KVK desk or guaranteed response time.

## Localization and accessibility

- Entire farmer journey uses complete `en`, `hi`, `doi` dictionaries; disease,
  crop, stage, validation, empty/error and accessibility strings included.
- Interpolate quantities using locale-aware formatting; retain canonical units
  and official names/URLs. Dates use the selected locale and stated local time.
- Set a matching language attribute on translated content. No all-caps or
  stretched Devanagari. Critical text wraps; do not ellipsize warning messages.
- Check actual Dogri voices at runtime; absent support offers an explicitly
  labelled Hindi fallback or text. English uses English speech. Do not claim
  translation quality or native Dogri speech without review/evidence.
- Language sheet keeps native labels: English, हिन्दी, डोगरी. Choice applies
  immediately without resetting cases, control timers or the selected field.
- Keyboard focus visible; sheets have focus management and return focus on
  close; status messages use appropriate live regions without announcing every
  telemetry tick. Respect reduced motion and 200% zoom.

## Shared component inventory

Field selector; language selector; source badge; freshness/status line; action
strip; root-zone gauge; accessible chart/table; alert item; recorded case card;
photo input/result; command remote; confirmation sheet; scheme checklist;
ledger row; source disclosure; error/retry; readable empty state.

Loading uses static skeletons plus descriptive text. Empty means “No record”,
not “No problem”. Stale/offline data remains readable with its timestamp, but
new output commands are disabled. HTTP success without domain acceptance is
not a successful action. All successful saves survive reload.

## Operator-console polish

1. Use grouped navigation: Monitor, Decisions, Records; add Guard/Schemes only
   when their services are implemented.
2. Raise baseline text sizes and remove 9 px metadata as primary information.
3. Simplify the dense header; clock/events belong in a quiet status area.
4. Give maps a proper legend, scale and data source; technical geometry remains
   available but is not the universal decorative hero.
5. Standardize section heading, spacing, tables, alerts and controls with the
   same tokens as the farmer app; preserve view-specific information hierarchy.
6. Keep prototype capability disclosure visible but concise; detailed ledger
   belongs in an About panel, not a tiny always-present wall of claims.
7. Preserve presenter, expert and capture flows, then align their typography
   and states. No redesign is complete if only the home route improves.

## Acceptance and evidence

Screenshots and browser checks: 360, 390, 768, 1280, 1440 px; all three languages;
200% zoom, keyboard, reduced motion, overflow and small-screen sheets. Core
journeys: diagnosis→persisted expert image, water start→elapsed estimate→Stop,
Guard start→expiry/Stop→reload, field switching, scheme unknown answers/source
expiry, offline failures and non-replayed commands. Preserve existing codec,
crop/alert safety and production demo regression tests.

Implementation and new verification are blocked by specialist provider access.
No new screen, model metric or feature is represented as delivered by this spec.
