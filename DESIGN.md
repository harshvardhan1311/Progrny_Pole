---
name: PROJECT PROGENY — Material 3 Field Workspace
description: A calm Material 3 operator workspace where tonal surfaces, Roboto typography, restrained photography, a radial brand palette and ranked evidence keep attention in priority order.
colors:
  primary: "#2A7B9B"
  primary-dark: "#1C5A76"
  on-primary: "#FFFFFF"
  primary-container: "#D7EDF6"
  on-primary-container: "#102F3B"
  secondary: "#57C785"
  secondary-dark: "#2E714D"
  on-secondary: "#0B2A19"
  secondary-container: "#DDF3E6"
  on-secondary-container: "#0E2B1B"
  tertiary: "#EDDD53"
  on-tertiary: "#2A2400"
  tertiary-container: "#FFF6C4"
  on-tertiary-container: "#2A2400"
  danger: "#D9534F"
  error-container: "#F9DEDC"
  canvas: "#F4F8F5"
  card: "#FFFFFF"
  surface-container-low: "#F6FAF7"
  surface-container: "#F1F6F2"
  ink: "#172B23"
  muted: "#4C6258"
  line: "#D3E2D8"
gradient:
  radial: "radial-gradient(#EDDD53, #57C785, #2A7B9B)"
typography:
  display:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(34px, 4vw, 54px)"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.01em"
  reading:
    fontFamily: "Roboto, Segoe UI, system-ui, sans-serif"
    fontSize: "27px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.025em"
rounded:
  card: "20px"
  attention: "24px"
  page-header: "28px"
  loading-card: "32px"
  control: "999px"
  input: "16px"
  badge: "999px"
spacing:
  tight: "8px"
  gap: "16px"
  section: "34px"
  cardPad: "20px"
  widePad: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "8px 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-dark}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "8px 18px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "8px 18px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.input}"
    padding: "10px 14px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "{spacing.cardPad}"
  nav-link-active:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.control}"
    padding: "9px 14px"
---

# Design System: PROJECT PROGENY

## Overview

**Creative North Star: “The Tonal Field Workspace.”**

This is a calm Material 3 operator surface, not a marketing page, a tool catalogue or an instrument wall. The user-pinned Material 3 styles supply the base: semantic color roles, Roboto type scale, 16–32px shapes, tonal surfaces, pill controls and two soft elevation tiers.

The active brand palette is a radial gradient of `#EDDD53`, `#57C785` and `#2A7B9B`. It is expressed as semantic roles: teal is primary, green is secondary, and yellow is tertiary. The gradient appears in the boot screen and photographic scrims; it never becomes unlabelled decoration over dense records.

Ten user-supplied images from `assest/` establish place only. Three optimized JPGs remain on Login, Overview and Crop Management. Seven large PNGs were converted to WebP and are used as restrained page-header context on Crop Health, Irrigation, Intrusion, Jeevamrit, Devices, Soil and Digital Field Identity. Images never carry evidence, diagnoses, savings or hardware claims.

The information order stays deliberately narrow: one ranked decision, one field pulse, one auditable record, then targets and boundaries. Every advisory keeps its basis and source. Demo state, `PROJECT_TARGET`, rule-only disease risk, `MODEL_UNAVAILABLE`, `PENDING_ANALYSIS` and experimental Jeevamrit states stay visible and are never upgraded into verified outcomes.

**Key characteristics:**
- Branded Material 3 boot screen with an indeterminate circular progress indicator and staged status text.
- Narrow 88px Material 3 navigation rail with icon plus short label on desktop; full drawer below `lg`.
- Tonal advisory rail with a primary-colored header on every route.
- Roboto type scale; tabular Roboto numerals for readings, mono reserved for device IDs and codes.
- White 20px cards, 24px attention items, 28px photographed headers, 32px loading card, 999px controls.
- Four ordered priority sections on Overview; ranked advisories with basis and source lines on every route.

## Colors

Material 3 roles are the implementation vocabulary. Legacy utility aliases (`forest`, `deep`, `leaf`, `amber`) point at the active roles so older class names stay consistent.

### Primary and secondary roles

- **Primary** (`#2A7B9B`): Filled buttons, focus rings, advisory header, progress indicator and photographic scrims. White on primary is **4.77:1**.
- **Primary Dark** (`#1C5A76`): Filled-button hover and the darker end of the teal ramp. White on primary dark is **7.57:1**.
- **Primary Container** (`#D7EDF6`): Tonal progress track and quiet primary surfaces; ink on it is **11.62:1**.
- **Secondary** (`#57C785`): Confirmation, completed progress steps and active rail indicators. Dark ink on secondary is **7.29:1**; white must not be used on this green.
- **Secondary Container** (`#DDF3E6`): Tonal buttons, success badges and active navigation indicators; ink on it is **13.07:1**.

### Tertiary and error roles

- **Tertiary** (`#EDDD53`) / **Tertiary Container** (`#FFF6C4`): Demo labelling and watch states. Yellow means “read carefully”, never “error”. Dark ink on tertiary is **11.16:1**; white must not be used on this yellow.
- **Fault Red** (`#D9534F`) / **Error Container** (`#F9DEDC`): Real faults, safety-blocked states, unread counts and destructive actions only.
- **Error Strong** (`#B33733`): Dangerous action ground where contrast must be preserved.

### Neutral roles

- **Field Canvas** (`#F4F8F5`): Page ground.
- **Surface** (`#FFFFFF`): Cards, topbar, inputs, dialogs and rail panels.
- **Surface Container Low** (`#F6FAF7`): Navigation rail, advisory rail and the loading card.
- **Surface Container** (`#F1F6F2`): Search field, neutral badges and nested panels.
- **Ink** (`#172B23`): Body text and primary headings on light surfaces; **14.93:1** on white.
- **On Surface Variant / Muted** (`#4C6258`): Labels, notes and evidence lines; **6.57:1** on white and **6.01:1** on surface container.
- **Outline Variant** (`#D3E2D8`): Hairline borders and dividers.

### Named rules

**The Image Sets Place Rule.** Photographs establish agricultural context only. No claim, diagnosis, saving or hardware state is inferred from an image.

**The Tonal Priority Rule.** The first ranked advisory uses primary container; state colors appear only where meaning changes.

**The Contrast-First Gradient Rule.** The radial gradient is permitted only behind scrims or on the boot surface. Text roles are chosen from verified foreground/background pairs, never from the raw gradient colors.

**The Sparse Accent Rule.** Teal appears on controls and structure. Green confirms, yellow asks for careful reading, and red marks faults. No content card gets a colored side stripe.

## Typography

**Font:** Roboto with Segoe UI, system-ui and sans-serif fallbacks. Material 3 is the user-pinned base, so the detector’s “overused font” warning for Roboto is accepted.

**Character:** A clear, workhorse UI sans carries all prose and headings. Weight and size do the hierarchy work; letter spacing stays restrained. Numbers that operators compare use Roboto with `tabular-nums`, not a separate mono face.

### Hierarchy

- **Display** (400, `clamp(34px, 4vw, 54px)`, 1.08, `-0.025em`): Page title. Photographed headers use the upper end of the range.
- **Headline** (500, 22px, 1.2): Priority-section and rail titles.
- **Title** (600, 14–18px, 1.3): Attention, advisory and card headings.
- **Body** (400, 13–15px, 1.55): Prose, tables, advisory detail and notes. Keep long copy near 66ch.
- **Label** (600, 10–11px, 1.3): Field labels, section kickers, badges and rail labels.
- **Reading** (400, 27px, tabular): Sensor values, water totals and voltage; unit text drops to 12px and medium weight.

### Named rules

**The Roboto Reading Rule.** Measurements use Roboto tabular numerals. Mono is reserved for device IDs, account emails, codes and keys.

**The Short Rail Label Rule.** Desktop rail labels are short, two-line maximum nouns; the full module name stays in a visually hidden span inside each link, plus search and the topbar context chip.

## Layout

- An 88px Material 3 navigation rail sits on the left at `lg` and above; below `lg` it becomes a 288px off-canvas drawer. Closed drawers are `invisible` and non-focusable.
- A 340px advisory rail is sticky at `xl` and above; below `xl` it becomes a slide-over opened from the topbar. The same closed-panel rule applies.
- Content is capped at 1680px. Main padding is 12px on mobile, 20px at `sm` and 24px at `lg`.
- The first viewport is ordered: demo strip, topbar, photographed page header, `01 Attention now`, `02 Field pulse`, advisory rail. Search and context selectors remain utilities.
- Priority sections use 34px top separation and no ruled survey ticks. The index is a 30px primary-container circle.
- Grids break at 640px for two KPI columns, 900px for the three attention cards, 1100px for four metric cells and 1280px for twin columns.
- The login view splits into an orchard photograph and a centered sign-in card; below 900px it stacks into a compact photographic header.
- The boot screen covers the viewport until auth restoration finishes and a 1.1s minimum display has elapsed.

## Elevation & Depth

Depth is ambient and structural. Hairline borders and tonal layering carry most separation; shadows add a soft, teal-tinted lift and never become the reason a surface reads as a card.

### Shadow vocabulary

- **Elevation 1** (`0 1px 2px rgba(12,58,72,0.08), 0 8px 24px rgba(12,58,72,0.06)`): Resting cards, rails and photographed headers.
- **Elevation 2** (`0 2px 6px rgba(12,58,72,0.12), 0 18px 40px rgba(12,58,72,0.11)`): Loading card, popovers, toasts and surfaces that leave the page flow.

### Named rules

**The Flat-By-Default Rule.** A surface gains a stronger shadow only when it physically leaves the page flow.

## Shapes

Cards use a 20px radius; attention items use 24px; photographed headers use 28px; the loading card uses 32px. Buttons, icon buttons, nav indicators, search, prompt chips and badges are pill-shaped at 999px. Inputs and tables use 16px radii. No survey ticks, colored side stripes or 3–6px card corners remain.

## Imagery

All images are atmospheric context and are stored as optimized files in `frontend/public/images`.

- `apple-orchard-drip.jpg`: Login visual under a radial teal/green/yellow scrim.
- `field-sensor-pole.jpg`: Overview page header under the same scrim.
- `tractor-wheat-field.jpg`: Crop Management page header; also blurred behind the boot scrim.
- `apple-leaf-inspection.webp`: Crop Health page header.
- `solar-pump-house.webp`: Irrigation page header.
- `perimeter-security-camera.webp`: Intrusion page header.
- `jeevamrit-fermentation-lab.webp`: Jeevamrit page header.
- `lora-field-gateway.webp`: Devices page header.
- `wheat-plants-closeup.webp`: Soil page header.
- `saffron-rajmash-intercrop.webp`: Digital Field Identity page header.

Images come from the user-supplied `assest/` folder. They set place only; no image is used as proof of a device, outcome, diagnosis or saving.

## Components

### Buttons

- **Shape:** 999px radius, 40px minimum height, `8px 18px` padding, 13px weight 600, 160ms state transitions.
- **Filled:** primary ground, white text, elevation 1; hover darkens to primary dark. Use for the single dominant action.
- **Outlined:** white ground, primary text, outline border; hover primary container.
- **Tonal:** secondary container ground with on-secondary-container text; used for secondary rail controls.
- **Danger:** error strong ground, white text; used for destructive actions only.
- **Text link:** primary, underlined with a 3px offset, used for secondary navigation and Refresh.

### Segmented buttons

- Container uses surface container with 4px padding and a 999px radius.
- Selected segment uses a white surface, primary-container text and elevation 1.
- Used for Crop Management views; selection is exposed with `role="tablist"` and `aria-selected`.

### Chips and badges

- Pill radius, 11px weight 600, `4px 10px` padding.
- States: ok (secondary container), warn (tertiary container), bad (error container), neutral (surface container), demo (solid tertiary with dark ink).
- Status lamps are small dots before labels; they never become side stripes.

### Cards and containers

- 20px radius, white ground, 1px outline-variant border, `20px` padding (`24px` at `sm`), elevation 1.
- Attention items use 24px radius and `22px` padding; the first ranked item uses primary container.
- No decorative head ticks or colored edges. Section titles are plain 16px weight 600 text.

### Inputs and fields

- 16px radius, 1px outline border, 44px minimum height, `10px 14px` padding, white ground.
- Focus: primary border plus a 3px primary-container halo. Global `:focus-visible` uses a 3px primary ring with 2px offset.
- Disabled controls drop to 45% opacity and keep `not-allowed`.

### Navigation rail

- Surface-container-low ground; 88px width at `lg` and above, 288px drawer below.
- Each item is a 72px Material 3 rail item: a 64×32 pill indicator above a two-line short label.
- Active indicator uses secondary container with on-secondary-container icon; active label uses on-surface.
- Group labels appear only in the mobile drawer. The full module name is exposed through a visually hidden span; the visible short label remains part of the accessible name. The brand mark is a 14px-radius primary tile.

### Loading screen

- Full-viewport boot surface with the radial brand gradient, a dark teal scrim and a blurred orchard image.
- Centered 32px-radius surface-container-low card with brand mark, staged status, three-step indicator and the PLC authority note.
- The indeterminate ring uses primary on primary-container; animation follows Material 3 circular progress behaviour and is disabled under reduced motion.
- Minimum display is 1.1s so navigation does not flash on fast sessions.

### Advisory rail and assistant

- Primary-colored header with `Advisory desk` and `Today’s decisions`; Advice / Assistant tabs use tonal active indicators.
- Each ranked card carries kind, title, detail, basis/source line and one action link.
- Assistant replies append basis and boundary in small muted text and state that no model is connected. Smoke answer stays rule-grounded.

### Attention items and metric strip

- Three-column attention band at `900px`; minimum 180px tall, with a status dot before the kind label. The first ranked item holds the only primary button on the Overview.
- Metric strips divide four cells with 1px rules; values are 27px Roboto tabular numerals, names are 11px muted labels, and notes explain the limit of the reading.

### Charts and map

- Recharts axes, grid and tooltip read `var(--color-muted)`, `var(--color-outline-variant)` and the elevation tokens rather than raw hex values.
- Chart wrappers expose `role="img"` with an accessible label.
- Leaflet uses primary outlines and secondary fills; the map inherits the Roboto stack.

### Demo strip

- Tertiary-container ground, on-tertiary-container text, hairline tertiary bottom border, 12px medium copy.
- Explicitly says simulated records are not real hardware or verified outcomes.

## Product truth guardrails

- The web app never claims final safety authority; the pump-house PLC retains it.
- Manual irrigation requires explicit `CONFIRM` and never bypasses PLC interlocks.
- Demo data is labelled `source="demo"` and never shown as a hardware connection.
- Weather disease risk is rule-based, never an image-confirmed diagnosis.
- `MODEL_UNAVAILABLE` and `PENDING_ANALYSIS` remain visible until a configured model and authorised review exist.
- Jeevamrit readiness remains experimental and unvalidated.
- `PROJECT_TARGET` is shown as measured only after a timer baseline has been measured.
- No achieved savings, yield forecasts, customer testimonials or real deployment evidence may be invented.

## Accessibility

- Preserve visible 3px focus rings and keyboard operation across all interactive elements.
- Keep text contrast at or above 4.5:1. Verified pairs include white/primary **4.77:1**, ink/secondary **7.29:1**, ink/tertiary **11.16:1**, ink/surface **14.93:1** and muted/surface **6.57:1**.
- Off-canvas rails must be hidden from focus when closed and restored at their sticky breakpoints.
- Loading status is exposed as `role="status"` with `aria-live="polite"`; the decorative ring and step bars are hidden from assistive technology.
- Respect `prefers-reduced-motion` by reducing transitions and stopping the loading ring.
- Announce status and toast changes without relying on color alone.

## Do's and Don'ts

### Do

- **Do** keep the advisory rail present on every route.
- **Do** give each advisory a basis line and a source line.
- **Do** label demo data, targets and capability boundaries in the visible surface.
- **Do** use the supplied images sparingly, under a radial-brand scrim.
- **Do** order Overview sections attention → pulse → record → boundaries.
- **Do** use Roboto tabular numerals for values that operators compare.

### Don't

- **Don't** turn a photograph into evidence, a diagnosis, a saving or a hardware claim.
- **Don't** place white text on the green or yellow role colors.
- **Don't** show every tool at once; detailed controls belong in their own module.
- **Don't** render an achieved saving, a diagnosis or a model answer the product cannot support.
- **Don't** reintroduce dark rails, survey ticks, mono readings or small card radii.
