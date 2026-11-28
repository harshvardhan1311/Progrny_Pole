# Farmer-first workspace design

Date: 2026-11-28  
Status: Design approved section-by-section; awaiting spec review before implementation.

## 1. Purpose

Turn the current PROGENY interface into a farmer-first workspace while keeping all backend integrations intact. The site is for farmers first; technical, device, network, and configuration work belongs in a separate technician workspace reached by the existing login role.

The redesign must not invent new claims or capabilities. The PLC keeps final safety authority, commands still require explicit `CONFIRM`, demo data stays labelled, disease risk stays rule-only, `MODEL_UNAVAILABLE` remains visible when no image model is connected, `PROJECT_TARGET` is never reported as an achieved saving, and Jeevamrit stays experimental.

## 2. Decisions confirmed with the user

1. Two login-based modes:
   - `farmer` → farmer workspace.
   - `technical_operator` and `administrator` → technician workspace.
   - Admin-only backend gates remain unchanged.
2. Advisory desk becomes a floating button plus sliding drawer.
3. Assistant is a deterministic help tool; no live model is implied.
4. Expert contact is a Fasal Saathi-style guided mock because no Digifarm reference or expert backend exists.
5. Crop recommendations use the existing `POST /api/recommendations/evaluate` rule endpoint.
6. Crop Management and Agricultural Production become four simple farmer pages.
7. Downloadable log is the existing activity/audit log, exported as a real `.xlsx` workbook.
8. Font becomes `Arial, Helvetica, sans-serif`; logo stays green.
9. Images stay light, visible, decorative, and spatially calm.

## 3. Role-based shells

### Source of truth

Use the existing role returned by `/api/auth/login` and `/api/auth/me`. No new login screen, role field, or user table is added.

### Farmer workspace

Visible navigation:

- Overview
- My Fields
- Crop Health & Recommendations
- Crop Management
- Production Records
- Irrigation (view-only status and history)
- Alerts

Wording is plain and task-based. Technical device, network, credential, setting, and verification screens are not shown. The advisory/help drawer is available on every farmer page.

### Technician workspace

Keep the existing technical modules, organised as:

- Operations: Overview, Live Field Monitoring, Smart Irrigation
- Intelligence: Crop Health & Disease, Intrusion, Weather
- Agriculture: Fields, Crop Health & Recommendations, Crop Management, Production Records, Jeevamrit
- Insights: Analytics, Devices, Notifications, Activity Log, Settings

The advisory/help drawer is also available to technicians, opening on Advice rather than Ask.

### Route behaviour

- `/` renders a role-specific Overview.
- Farmer-facing routes: `/fields`, `/recommendations`, `/crops`, `/production`, `/irrigation`, `/notifications`.
- Technician-facing routes keep existing technical paths (`/field-identity`, `/crop-health`, `/devices`, `/settings`, etc.), use the same split agriculture paths (`/fields`, `/recommendations`, `/crops`, `/production`), and add `/activity`.
- Direct navigation to a route outside the signed-in mode redirects to that mode’s Overview with a short notice.
- The old tabbed `/crops` page is replaced by separate Crop Management and Production Records pages.

Sketch:

```text
FARMER                                  TECHNICIAN
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ green logo  Farm ▾ Field ▾   │        │ green logo  Search  Farm/Field│
│ Home My Fields Crop Health   │        │ Ops  Intelligence  Agriculture│
│ Crops Production Irrigation  │        │ Devices  Alerts  Settings     │
│ Alerts        [Advisory ●]   │        │              [Advisory ●]     │
└──────────────────────────────┘        └──────────────────────────────┘
```

## 4. Floating advisory and help drawer

Replace the sticky right-hand advisory column with a floating action button and sliding drawer.

```text
Page content uses the full width
                         ┌──────────────────────────┐
                         │ Advisory & Help      ×  │
                         │ [Advice] [Ask]           │
                         │ ───────────────────────  │
                         │ Today’s decisions        │
                         │ Act now / Watch / Know   │
                         │ Basis: …  Source: …      │
                         └──────────────────────────┘
                                        ( ● 2 )
```

Behaviour:

- Floating button sits bottom-right on every page.
- Count badge appears only when ranked advisories exist.
- Drawer slides from the right; full width on mobile, about 380 px on desktop.
- Closes with `×`, backdrop click, or `Escape`. Focus returns to the trigger.
- Farmer mode opens on **Ask**; technician mode opens on **Advice**.
- Advice tab keeps existing `buildAdvisories()` results, priority, evidence, provenance, and links.
- Ask tab uses `answerQuestion()` from `frontend/src/lib/advice.ts`, extended with farmer help topics.
- Every assistant reply shows plain steps plus **Basis** and **Boundary**.
- Assistant label: **Help assistant · rule-based, no model connected**.
- Starter prompts include: register a new field, add a crop, record a harvest, find crop recommendations, understand an irrigation hold, and download the activity log.
- Field registration answer must say that creating fields is administrator-controlled in this deployment; it must not grant or imply farmer permission.

## 5. Farmer pages

### My Fields

- Reads `/api/farms`, `/api/fields`, `/api/field-profile/{id}`, and alert/irrigation status already used elsewhere.
- Shows field cards with soil and irrigation snapshot and latest field alerts.
- “Need a new field?” opens the assistant answer rather than a fake farmer form.

### Crop Health & Recommendations

- Reads crop health, weather, and field/soil records already used by the app.
- Calls `POST /api/recommendations/evaluate` using the selected field where available, with manual overrides retained.
- Presents simple suitability cards with basis, missing information, water need, natural-input note, and caveat.
- Shows rule-only disease risk and `MODEL_UNAVAILABLE` where applicable.
- No yield forecast or guaranteed outcome.

### Crop Management

- Uses `/api/crops`.
- Registered crops, growth-stage timeline, add crop, update stage.
- One primary action: add crop.

### Production Records

- Uses `/api/production`.
- Harvest log, record harvest, simple by-crop quantity chart.
- Quantities are operator-entered records, not generated yield.

Flow:

```text
My Fields  →  Crop Health & Recommendations  →  Crop Management  →  Production Records
  where?         does this crop fit?              what is growing?      what was harvested?
```

Technician mode uses the same split Crop Management and Production Records pages while retaining crop-image verification and Jeevamrit pages.

## 6. Expert help mock

Lives inside the drawer, linked from the Ask tab.

```text
Ask tab
  Quick answers      [Need a person?]
                          ↓
Expert help (demo)
  1. Crop:  Wheat  Rice  Cotton  Vegetables  Other
  2. Issue: Water  Pest/disease  Soil  Equipment  Other
  3. Question / preferred callback time
  → Suggested answer from rule bank
  → “Request prepared — demo only; no expert contacted”
```

Rules:

- Farmer mode gets this flow; technician mode keeps the real crop-image verification workflow.
- Small Q&A library reuses existing deterministic answers.
- No expert names, phone numbers, availability, confirmed call bookings, or AI diagnoses are fabricated.
- Boundary: **Guided help mock · no live expert or model connected**.
- Image-related questions retain `MODEL_UNAVAILABLE` behaviour.

## 7. Excel activity-log export

### Backend

`AuditLog` already stores `created_at`, `actor`, `action`, `target`, `detail`, and `result`. No schema change and no change to `audit()` writing behaviour.

Add to `backend/app/routers/analytics.py`:

- `GET /api/analytics/activity?days=30` — JSON preview of recent audit entries, gated to `technical_operator` or above.
- `GET /api/analytics/activity.xlsx?days=30` — real `.xlsx` workbook, same role gate.

Workbook:

- Columns: `timestamp`, `actor`, `action`, `target`, `result`, `detail` (JSON text).
- Frozen header row, auto-filter, readable column widths.
- Filename: `progeny-activity-YYYY-MM-DD.xlsx`.
- Media type: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.

Add dependency:

```text
openpyxl>=3.1,<4
```

### Frontend

- Add technician page **Activity Log** at `/activity`.
- Shows preview table from `/api/analytics/activity`.
- Date-range control uses the existing days pattern.
- Download button uses existing `api.download()` from `frontend/src/lib/api.ts`.
- Farmer help explains where logs are but does not expose the button.

## 8. Visual system

### Typography

Replace:

```css
--font-sans: "Roboto", "Segoe UI", system-ui, -apple-system, sans-serif;
```

with:

```css
--font-sans: Arial, Helvetica, sans-serif;
```

Mono remains for IDs, tokens, timestamps, and log detail.

### Logo

Use the existing dark-green token `#2E714D` for `.nav-mark` and any brand mark, with a white leaf icon. Do not use the blue primary for the logo.

### Images

Reuse the ten existing files in `frontend/public/images/`. No generated imagery is required. Map new page backdrops:

- My Fields → `saffron-rajmash-intercrop.webp`
- Crop Health & Recommendations → `wheat-plants-closeup.webp`
- Crop Management → `tractor-wheat-field.jpg`
- Production Records → `apple-orchard-drip.jpg`
- Activity Log → `lora-field-gateway.webp`

Existing mappings remain for Irrigation, Devices, Crop Health, Field Identity, Intrusion, Jeevamrit, Overview, Soil, and login.

### Image treatment

- Replace the dark 94% `--page-scrim` and radial tints with a soft off-white wash.
- Page title/subtitle return to dark ink on the left.
- Photo stays visible on the quieter right side.
- `background-size: cover`, `background-position: center right`.
- Images are decorative; they carry no evidence, data, or claims.
- Login/loading screens keep the brand palette but use lighter overlays where imagery appears.

### Spacing

- Wider content column now that the sticky advisory rail is gone.
- Larger section gaps and calmer card grouping.
- One primary action per page.
- Fewer stacked pills and borders; negative space separates content.

## 9. Truth and safety constraints

Must remain true after implementation:

- PLC retains final safety authority; web commands never bypass interlocks.
- Irrigation commands require explicit `CONFIRM`.
- Demo mode is visibly labelled and never counts as a hardware connection.
- Disease risk is weather-derived rule output, not image confirmation or diagnosis.
- `MODEL_UNAVAILABLE` remains visible when no image model is connected.
- `PROJECT_TARGET` is not reported as achieved savings.
- Jeevamrit remains experimental.
- No fabricated yield, AI model, expert availability, savings, or deployment claim.
- Backend role gates remain authoritative even if a UI is hidden.

## 10. Likely files touched

Frontend:

- `frontend/src/App.tsx`
- `frontend/src/components/Shell.tsx`
- `frontend/src/components/AdvisoryRail.tsx` or replacement drawer component
- `frontend/src/lib/advice.ts`
- `frontend/src/pages/Crops.tsx` split into focused pages
- new farmer page components under `frontend/src/pages/`
- new technician `ActivityLog.tsx`
- `frontend/src/index.css`

Backend:

- `backend/app/routers/analytics.py`
- `backend/requirements.txt`
- backend tests for role gate and workbook content

## 11. Implementation phases

1. Introduce role-based shell selection and route guards; keep backend permissions unchanged.
2. Replace sticky advisory rail with floating drawer; extend deterministic help answers.
3. Split crop/production tab page into four focused pages; wire recommendations to existing rule endpoint.
4. Add expert-help mock inside drawer.
5. Add activity JSON + XLSX endpoints, frontend Activity Log page, and tests.
6. Apply typography, green logo, light image treatment, and spacing pass.
7. Verify with build, backend tests, browser/DOM/axe/asset checks at desktop, tablet, and mobile widths.

No database migration is planned.

## 12. Acceptance criteria

- Farmer login never sees device/network/settings pages; technician login sees them.
- Administrator-only actions still fail at the backend for technician and farmer logins.
- Advisory opens from a floating button and slides in; no sticky advisory column remains.
- Assistant answers farmer questions with steps, Basis, and Boundary; no live model claim.
- Expert help clearly says it is a demo and that no expert was contacted.
- Four farmer crop/production pages exist and the old tabbed `/crops` view is gone.
- Crop suitability results come from `/api/recommendations/evaluate` and retain caveats.
- Technician Activity Log downloads a valid `.xlsx` workbook with the required columns.
- Font is Arial, logo is green, images are visibly lighter, and layouts remain uncluttered at 1440, 900, and 390 px.
- No truth/safety constraint listed in section 9 is violated.

## 13. Verification baseline

Run from `progeny-platform`:

```bash
cd frontend && npm run build
cd ../backend && python -m pytest tests -q
```

Browser checks:

- No horizontal overflow at 1440, 900, and 390 px.
- axe check reports 0 violations.
- All referenced images return HTTP 200 and are visibly rendered, not hidden behind an opaque gradient.
- Drawer keyboard behaviour works: trigger focus, `Escape`, backdrop click, focus return.
- Demo strip remains visible in demo mode.

## 14. Out of scope

- Real AI model integration.
- Live expert directory, booking, calling, or payment.
- New login roles or field-creation permission for farmers.
- New generated images.
- Docker/deployment validation beyond existing setup.
- Removing backend integrations used by technician workflows.
