# Role Shell, Advisory Drawer, and Visual System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add login-based farmer/technician shells, replace the sticky advisory rail with a floating sliding drawer, extend deterministic help with expert mock, and apply the Arial/green/light-image visual pass.

**Architecture:** Roles come from the existing `AuthContext`; a small role helper decides allowed paths and navigation. `Shell` renders mode-specific navigation and a floating drawer trigger. The drawer reuses existing advisory rules and deterministic answers; no new backend or model is introduced.

**Tech Stack:** React 19, TypeScript, React Router 7, Tailwind 4, existing CSS layers, lucide-react.

---

## File structure

- Create `frontend/src/lib/role.ts` — role-to-mode and path allowance helpers.
- Create `frontend/src/components/AdvisoryDrawer.tsx` — drawer UI with Advice/Ask tabs.
- Create `frontend/src/components/ExpertHelp.tsx` — local-only expert-help mock.
- Modify `frontend/src/App.tsx` — guard routes by mode.
- Modify `frontend/src/components/Shell.tsx` — mode-specific nav, floating trigger, drawer.
- Modify `frontend/src/components/AdvisoryRail.tsx` — keep as compatibility wrapper or remove after drawer adoption.
- Modify `frontend/src/lib/advice.ts` — farmer help answers and prompts.
- Modify `frontend/src/index.css` — font, green logo, drawer styles, lighter images, spacing.
- Test: browser build/manual DOM and axe checks; no unit test runner exists in frontend.

## Tasks

### Task 1: Role mode helper and route guard

**Files:**
- Create: `frontend/src/lib/role.ts`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Create the role helper**

Create `frontend/src/lib/role.ts` with:

```ts
import type { Role } from './types'

export type Mode = 'farmer' | 'technician'

const FARMER_PATHS = new Set([
  '/', '/fields', '/recommendations', '/crops', '/production', '/irrigation', '/notifications',
])

const TECHNICIAN_PATHS = new Set([
  '/', '/field-monitoring', '/irrigation', '/crop-health', '/intrusion', '/weather',
  '/fields', '/recommendations', '/crops', '/production', '/jeevamrit', '/analytics',
  '/devices', '/notifications', '/activity', '/settings', '/soil', '/field-identity',
])

export function modeForRole(role: Role | undefined): Mode {
  return role === 'farmer' ? 'farmer' : 'technician'
}

export function allowedPath(mode: Mode, path: string): boolean {
  return (mode === 'farmer' ? FARMER_PATHS : TECHNICIAN_PATHS).has(path)
}
```

- [ ] **Step 2: Guard routes in App**

In `frontend/src/App.tsx`, change the React Router import to:

```tsx
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
```

Add this import after `useAuth`:

```tsx
import { allowedPath, modeForRole } from './lib/role'
```

Add `const location = useLocation()` immediately after `const { user, ready } = useAuth()`.

Insert after `if (!user) return <Login />`:

```tsx
const mode = modeForRole(user.role)
if (!allowedPath(mode, location.pathname)) return <Navigate to="/" replace />
```

### Task 2: Mode-specific navigation in Shell

**Files:**
- Create: `frontend/src/lib/nav.ts`
- Modify: `frontend/src/components/Shell.tsx`
- Modify: `frontend/src/pages/Irrigation.tsx`

- [ ] **Step 1: Create navigation definitions**

Create `frontend/src/lib/nav.ts` with:

```ts
import {
  Activity, AlertTriangle, Bell, Bug, CalendarDays, CloudSun, Cpu, Droplets,
  FlaskConical, Gauge, LayoutDashboard, Leaf, Map, Radio, Settings,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  short: string
  icon: LucideIcon
  group: string
}

export const FARMER_NAV: NavItem[] = [
  { path: '/', label: 'Overview', short: 'Home', icon: LayoutDashboard, group: 'Farm' },
  { path: '/fields', label: 'My Fields', short: 'My Fields', icon: Map, group: 'Farm' },
  { path: '/recommendations', label: 'Crop Health & Recommendations', short: 'Crop Health', icon: Leaf, group: 'Grow' },
  { path: '/crops', label: 'Crop Management', short: 'Crops', icon: CalendarDays, group: 'Grow' },
  { path: '/production', label: 'Production Records', short: 'Harvest', icon: Gauge, group: 'Grow' },
  { path: '/irrigation', label: 'Irrigation', short: 'Irrigation', icon: Droplets, group: 'Farm' },
  { path: '/notifications', label: 'Alerts', short: 'Alerts', icon: Bell, group: 'Farm' },
]

export const TECHNICIAN_NAV: NavItem[] = [
  { path: '/', label: 'Overview', short: 'Overview', icon: LayoutDashboard, group: 'Operations' },
  { path: '/field-monitoring', label: 'Live Field Monitoring', short: 'Live Field', icon: Radio, group: 'Operations' },
  { path: '/irrigation', label: 'Smart Irrigation', short: 'Irrigation', icon: Droplets, group: 'Operations' },
  { path: '/crop-health', label: 'Crop Health & Disease', short: 'Crop Health', icon: Bug, group: 'Intelligence' },
  { path: '/intrusion', label: 'Animal Intrusion', short: 'Intrusion', icon: AlertTriangle, group: 'Intelligence' },
  { path: '/weather', label: 'Weather & Environment', short: 'Weather', icon: CloudSun, group: 'Intelligence' },
  { path: '/fields', label: 'Fields', short: 'Fields', icon: Map, group: 'Agriculture' },
  { path: '/recommendations', label: 'Crop Health & Recommendations', short: 'Recommend', icon: Leaf, group: 'Agriculture' },
  { path: '/crops', label: 'Crop Management', short: 'Crops', icon: CalendarDays, group: 'Agriculture' },
  { path: '/production', label: 'Production Records', short: 'Production', icon: Gauge, group: 'Agriculture' },
  { path: '/jeevamrit', label: 'Jeevamrit Laboratory', short: 'Jeevamrit', icon: FlaskConical, group: 'Agriculture' },
  { path: '/soil', label: 'Soil Intelligence', short: 'Soil', icon: Leaf, group: 'Agriculture' },
  { path: '/field-identity', label: 'Digital Field Identity', short: 'Field ID', icon: Map, group: 'Agriculture' },
  { path: '/analytics', label: 'Analytics & Reports', short: 'Analytics', icon: Gauge, group: 'Insights' },
  { path: '/devices', label: 'Device & Network Management', short: 'Devices', icon: Cpu, group: 'Insights' },
  { path: '/notifications', label: 'Notifications', short: 'Alerts', icon: Bell, group: 'Insights' },
  { path: '/activity', label: 'Activity Log', short: 'Activity', icon: Activity, group: 'Insights' },
  { path: '/settings', label: 'System Settings', short: 'Settings', icon: Settings, group: 'Insights' },
]

export const FARMER_GROUPS = ['Farm', 'Grow']

export const TECHNICIAN_GROUPS = ['Operations', 'Intelligence', 'Agriculture', 'Insights']
```

- [ ] **Step 2: Wire mode-specific navigation into Shell**

In `frontend/src/components/Shell.tsx`, replace lines 1-29 with:

```tsx
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Bell, Leaf, Menu, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { AdvisoryRail } from './AdvisoryRail'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { allowedPath, modeForRole } from '../lib/role'
import { FARMER_GROUPS, FARMER_NAV, TECHNICIAN_GROUPS, TECHNICIAN_NAV } from '../lib/nav'
import { Badge, SourceTag } from './ui'
```

Inside `Shell`, after `const { user, logout } = useAuth()`, add:

```tsx
const mode = modeForRole(user?.role)
const nav = mode === 'farmer' ? FARMER_NAV : TECHNICIAN_NAV
const groups = mode === 'farmer' ? FARMER_GROUPS : TECHNICIAN_GROUPS
```

Replace `NAV` with `nav` in `matches`, `current`, and the nav rendering loop. Replace `visibleNav` with `nav`. Keep the existing `railOpen`/`AdvisoryRail` for now; Task 3 replaces it with the drawer.

- [ ] **Step 3: Make farmer irrigation view-only**

In `frontend/src/pages/Irrigation.tsx`, import `useAuth` from `../context/AuthContext` and add:

```tsx
const { user } = useAuth()
const canCommand = user?.role !== 'farmer'
```

Gate all mutating controls with `canCommand`: fault-injection card, Configure zone button and modal, editable zone threshold/target/minute inputs, start/stop buttons, and the explicit `CONFIRM` command modal. For farmers, show the zone values as static text and add this note:

```tsx
{!canCommand && <p className="text-xs text-muted">Irrigation requests are submitted by an operator. The PLC retains final safety authority.</p>}
```

Keep the existing `can('administrator')` gates, backend permissions, and explicit `CONFIRM` behaviour unchanged.

### Task 3: Floating advisory drawer and Ask tab

**Files:**
- Create: `frontend/src/components/AdvisoryDrawer.tsx`
- Create: `frontend/src/components/ExpertHelp.tsx` (Task 5 code pulled forward so the drawer import builds)
- Modify: `frontend/src/components/Shell.tsx`

Note: Task 5 is considered implemented by this task; later verification covers the expert-help mock.

- [ ] **Step 1: Create the drawer skeleton**

Create `frontend/src/components/AdvisoryDrawer.tsx` with:

```tsx
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Sparkles, X } from 'lucide-react'
import { ExpertHelp } from './ExpertHelp'
import { answerQuestion, buildAdvisories, SUGGESTED_QUESTIONS, type AdviceContext } from '../lib/advice'
import type { Mode } from '../lib/role'
import { useResource } from '../lib/useResource'

type Message = { id: string; role: 'system' | 'user'; text: string; basis?: string; boundary?: string }

const PRACTICES = [
  {
    title: 'Sensor-guided irrigation',
    text: 'Start from zone moisture thresholds, then let the PLC validate power, flow and interlocks. This platform records the decision trail.',
  },
  {
    title: 'Weather-triggered scouting',
    text: 'Use temperature, humidity and leaf wetness to decide when to inspect crops. Weather rules produce risk, never image confirmation.',
  },
]

export function AdvisoryDrawer({ open, mode, onClose, onCountChange }: {
  open: boolean
  mode: Mode
  onClose: () => void
  onCountChange?: (count: number) => void
}) {
  const irrigation = useResource<any>('/api/irrigation/recommendations', [], 15000)
  const cropHealth = useResource<any>('/api/crop-health', [], 30000)
  const summary = useResource<any>('/api/analytics/summary', [], 30000)
  const alerts = useResource<any>('/api/alerts?limit=6', [], 15000)
  const weather = useResource<any>('/api/weather?hours=24', [], 30000)
  const [tab, setTab] = useState<'advice' | 'ask'>(mode === 'farmer' ? 'ask' : 'advice')
  const [question, setQuestion] = useState('')
  const [expertOpen, setExpertOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([{
    id: 'welcome',
    role: 'system',
    text: 'I answer simple farm questions from current PROGENY records and configured rules. No model is connected.',
    basis: 'Rule-based assistant · no model connected',
  }])
  const closeRef = useRef<HTMLButtonElement>(null)

  const context: AdviceContext = useMemo(() => ({
    irrigation: irrigation.data, cropHealth: cropHealth.data, summary: summary.data,
    alerts: alerts.data, weather: weather.data,
  }), [irrigation.data, cropHealth.data, summary.data, alerts.data, weather.data])
  const advisories = useMemo(() => buildAdvisories(context), [context])

  useEffect(() => { onCountChange?.(advisories.length) }, [advisories.length, onCountChange])
  useEffect(() => { setTab(mode === 'farmer' ? 'ask' : 'advice') }, [mode])
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const ask = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const answer = answerQuestion(trimmed, context)
    setMessages((current) => [
      ...current.slice(-5),
      { id: crypto.randomUUID(), role: 'user', text: trimmed },
      { id: crypto.randomUUID(), role: 'system', text: answer.text, basis: answer.basis, boundary: answer.boundary },
    ])
    setQuestion('')
  }

  if (!open) return null
  return <>
    <button className="drawer-scrim" aria-label="Close advisory panel" onClick={onClose} />
    <aside className="drawer-panel" role="dialog" aria-modal="true" aria-label="Advisory and help">
      <div className="drawer-head">
        <div><p className="rail-kicker">Advisory desk</p><h2 className="rail-title">Advisory & Help</h2></div>
        <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="Close advisory panel"><X className="h-4 w-4" /></button>
      </div>
      <div className="rail-tabs" role="tablist" aria-label="Advisory views">
        <button role="tab" aria-selected={tab === 'advice'} className={`rail-tab ${tab === 'advice' ? 'is-active' : ''}`} onClick={() => setTab('advice')}>Advice</button>
        <button role="tab" aria-selected={tab === 'ask'} className={`rail-tab ${tab === 'ask' ? 'is-active' : ''}`} onClick={() => setTab('ask')}>Ask</button>
      </div>
      <div className="rail-body">{tab === 'advice' ? <div role="tabpanel" aria-label="Advice">
        {advisories.length === 0
          ? <div className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">No threshold requires attention in the current records. Rule outputs remain available in each module.</div>
          : advisories.map((item) => <article key={item.id} className={`advice-card ${item.priority === 'act' ? 'is-act' : item.priority === 'watch' ? 'is-watch' : ''}`}>
            <p className="advice-kind">{item.kind} · {item.priority}</p>
            <h3 className="advice-title">{item.title}</h3>
            <p className="advice-text">{item.detail}</p>
            <p className="advice-evidence">Basis: {item.evidence.join(' · ')}<br />Source: {item.provenance}</p>
            {item.action && <Link className="text-link mt-2 inline-flex items-center gap-1" to={item.action.path}>
              {item.action.label} <ArrowUpRight className="h-3 w-3" aria-hidden />
            </Link>}
          </article>)}
        <details className="practice-box mt-3">
          <summary>Current practices used here</summary>
          <div className="practice-list">{PRACTICES.map((practice) => <div key={practice.title} className="practice-item">
            <p className="font-semibold text-deep">{practice.title}</p><p>{practice.text}</p>
          </div>)}</div>
          <p className="mt-3 text-[10px] leading-snug text-muted">Practices are methods supported by the platform, not guarantees of outcome.</p>
        </details>
      </div> : <div role="tabpanel" aria-label="Ask">
        <div className="assistant-note"><strong>Help assistant.</strong> Rule-based, no model connected. Answers come from stored records and configured rules.</div>
        {expertOpen ? <ExpertHelp onClose={() => setExpertOpen(false)} /> : <>
          <button className="btn-outline mt-3 w-full" onClick={() => setExpertOpen(true)}>Need a person? Open expert help (demo)</button>
          <div className="assistant-log" aria-live="polite">
            {messages.map((message) => <div key={message.id} className={`assistant-msg ${message.role === 'user' ? 'is-user' : 'is-system'}`}>
              {message.text}
              {message.role === 'system' && (message.basis || message.boundary) && <small>
                {message.basis && <>Basis: {message.basis}<br /></>}
                {message.boundary && <>Boundary: {message.boundary}</>}
              </small>}
            </div>)}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((prompt) => <button key={prompt} type="button" className="prompt-chip" onClick={() => ask(prompt)}>{prompt}</button>)}
          </div>
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); ask(question) }} className="flex gap-2">
            <label className="sr-only" htmlFor="assistant-question">Ask a farm question</label>
            <input id="assistant-question" className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about fields, crops, irrigation…" />
            <button className="btn-primary px-3" type="submit" aria-label="Send question"><Sparkles className="h-4 w-4" /></button>
          </form>
        </>}
      </div>}</div>
    </aside>
  </>
}
```

- [ ] **Step 4: Replace the sticky rail with the floating trigger**

In `Shell.tsx`:

- Change the React import to include `useCallback`:
  ```tsx
  import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
  ```
- Replace the `AdvisoryRail` import with `AdvisoryDrawer`.
- Replace `railOpen` state with:
  ```tsx
  const [drawerOpen, setDrawerOpen] = useState(false)
  const fabRef = useRef<HTMLButtonElement>(null)
  const closeDrawer = useCallback(() => { setDrawerOpen(false); fabRef.current?.focus() }, [])
  ```
- Add `setDrawerOpen(false)` to the existing location-change effect.
- Delete the existing advisory trigger button in the topbar (the `btn-tonal` button with `Sparkles`) and the sticky `<aside>` block containing `<AdvisoryRail ... />`.
- After `<main>{children}</main>`, add:
  ```tsx
  <button
    ref={fabRef}
    className="advisory-fab"
    onClick={() => setDrawerOpen(true)}
    aria-label={`Open advisory and help panel, ${advisoryCount} ranked items`}
  >
    <Sparkles className="h-5 w-5" aria-hidden />
    {advisoryCount > 0 && <span className="advisory-fab__count">{advisoryCount}</span>}
  </button>
  <AdvisoryDrawer open={drawerOpen} mode={mode} onClose={closeDrawer} onCountChange={setAdvisoryCount} />
  ```

### Task 4: Farmer help answers in advice.ts

**Files:**
- Modify: `frontend/src/lib/advice.ts`

- [ ] **Step 1: Add farmer help branches before the final return**

Insert immediately before the final `return { text: 'I can explain irrigation rules…' }`:

```ts
  if (/register|new field|add field|field registration/.test(q)) {
    return {
      text: 'Open My Fields to see the fields already assigned. New fields are registered by an administrator in Technician mode → Fields. Ask your administrator to add the field; your current role cannot create it.',
      basis: 'Field creation is gated to administrator in /api/fields.',
      boundary: 'No farmer permission or backend change is implied.',
    }
  }

  if (/harvest|production|production record/.test(q)) {
    return {
      text: 'Open Production Records and choose “Record harvest”. Enter the field, linked crop if available, harvest date and quantity in kg. Only enter what you actually harvested.',
      basis: 'Production records are stored through /api/production.',
      boundary: 'The platform does not generate yield, forecasts or quality grades.',
    }
  }

  if (/recommend|suitab|which crop/.test(q)) {
    return {
      text: 'Open Crop Health & Recommendations. Choose a field or enter soil readings, then choose “Check crops”. Each result shows the rule basis, missing information and caveats.',
      basis: 'POST /api/recommendations/evaluate uses stored field/soil context and configured rule bands.',
      boundary: 'Suitability is guidance, not a yield promise or disease diagnosis.',
    }
  }

  if (/activity|audit|log|excel|xlsx/.test(q)) {
    return {
      text: 'Activity logs are in Technician mode → Activity Log. Choose a period and use “Download Excel”. If you are signed in as a farmer, ask a technician or administrator for the workbook.',
      basis: 'AuditLog entries exported as .xlsx from /api/analytics/activity.xlsx.',
      boundary: 'The full audit trail is technician-only; a logged request is not proof of physical execution.',
    }
  }
```

- [ ] **Step 2: Replace suggested questions**

Replace the `SUGGESTED_QUESTIONS` array at the end of the file with:

```ts
export const SUGGESTED_QUESTIONS = [
  'How do I register a new field?',
  'How do I record a harvest?',
  'How do I check crop recommendations?',
  'Why is irrigation held?',
  'How do I download activity logs?',
]
```

### Task 5: Expert help mock

**Files:**
- Create: `frontend/src/components/ExpertHelp.tsx`

- [ ] **Step 1: Create the local-only component**

Create `frontend/src/components/ExpertHelp.tsx` with:

```tsx
import { useState, type FormEvent } from 'react'
import { Field } from './ui'

const CROPS = ['Wheat', 'Rice', 'Cotton', 'Vegetables', 'Other']
const ISSUES = ['Water', 'Pest/disease', 'Soil', 'Equipment', 'Other']

export function ExpertHelp({ onClose }: { onClose: () => void }) {
  const [crop, setCrop] = useState(CROPS[0])
  const [issue, setIssue] = useState(ISSUES[0])
  const [question, setQuestion] = useState('')
  const [callback, setCallback] = useState('')
  const [prepared, setPrepared] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setPrepared(true)
  }

  return (
    <section className="mt-3 rounded-2xl border border-line bg-canvas p-4" aria-label="Expert help demo">
      <div className="flex items-center justify-between gap-2">
        <div><p className="rail-kicker text-deep">Expert help</p><h3 className="section-title">Guided help mock</h3></div>
        <button className="btn-outline py-1 text-xs" onClick={onClose}>Back to Ask</button>
      </div>
      <p className="mt-2 text-xs text-muted">No live expert or model is connected. This prepares a request for demonstration only.</p>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <Field label="Crop"><select className="input" value={crop} onChange={(e) => setCrop(e.target.value)}>{CROPS.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Issue"><select className="input" value={issue} onChange={(e) => setIssue(e.target.value)}>{ISSUES.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Question"><textarea className="input min-h-24" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What do you need help with?" /></Field>
        <Field label="Preferred callback time" hint="Optional; no call is booked"><input className="input" value={callback} onChange={(e) => setCallback(e.target.value)} placeholder="e.g. tomorrow morning" /></Field>
        <button className="btn-primary w-full" type="submit">Prepare request</button>
      </form>
      {prepared && <div className="mt-3 rounded-2xl border border-forest bg-forest/10 p-3 text-xs text-forest" role="status">
        Request prepared for {crop} · {issue}. Demo only; no expert has been contacted.
      </div>}
      <p className="mt-3 text-[11px] text-muted">For disease questions, image classification remains {`MODEL_UNAVAILABLE`}. Expert verification stays with a person.</p>
    </section>
  )
}
```

- [ ] **Step 2: Build to verify imports**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build fails only if earlier drawer wiring is incomplete; resolve before continuing.

### Task 6: Visual CSS pass

**Files:**
- Modify: `frontend/src/index.css`
- Modify: `frontend/src/components/Shell.tsx`

- [ ] **Step 1: Change font and image washes**

Replace line 66:

```css
--font-sans: "Roboto", "Segoe UI", system-ui, -apple-system, sans-serif;
```

with:

```css
--font-sans: Arial, Helvetica, sans-serif;
```

Replace lines 79-82 with:

```css
  --brand-gradient: radial-gradient(circle at 16% 12%, #EDDD53 0%, transparent 34%), radial-gradient(circle at 84% 18%, #57C785 0%, transparent 38%), radial-gradient(circle at 48% 100%, #2A7B9B 0%, transparent 62%);
  --page-scrim: linear-gradient(90deg, rgba(247, 251, 248, 0.97) 0%, rgba(247, 251, 248, 0.90) 52%, rgba(247, 251, 248, 0.62) 100%);
  --login-scrim: linear-gradient(180deg, rgba(247, 251, 248, 0.92) 0%, rgba(247, 251, 248, 0.84) 55%, rgba(247, 251, 248, 0.96) 100%);
  --loading-scrim: linear-gradient(180deg, rgba(8, 38, 46, 0.84) 0%, rgba(8, 38, 46, 0.94) 100%);
```

- [ ] **Step 2: Make the logo green**

Add after `--color-primary-dark`:

```css
  --color-logo: #2E714D;
```

Replace the `.nav-mark` rule at lines 451-460 with:

```css
  .nav-mark {
    display: grid;
    height: 42px;
    width: 42px;
    flex: none;
    place-items: center;
    border-radius: 14px;
    background: var(--color-logo);
    color: #FFFFFF;
  }
```

- [ ] **Step 3: Lighten page headers and login text**

Replace lines 594-603 with:

```css
    background-image: var(--page-scrim), var(--page-visual);
    background-size: cover;
    background-position: center right;
    background-repeat: no-repeat;
  }
  @media (min-width: 768px) { .page-head--visual { align-items: flex-end; min-height: 220px; padding: 36px 40px; } }
  .page-head--visual .page-title { color: var(--color-ink); font-size: clamp(36px, 4.4vw, 54px); }
  .page-head--visual .page-subtitle { color: var(--color-muted); opacity: 1; }
```

In `.login-visual h1`, `.login-visual p`, and `.login-visual li`, change `var(--color-on-primary)` to `var(--color-ink)` or `var(--color-muted)` and set `opacity: 1`.

- [ ] **Step 4: Add drawer and FAB styles**

Replace the `/* Advisory rail */` block at lines 688-740 with drawer styles that keep the existing `.rail-*`, `.advice-*`, `.assistant-*`, and `.prompt-chip` rules and add:

```css
  .advisory-fab {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 55;
    display: grid;
    height: 56px;
    width: 56px;
    place-items: center;
    border: 0;
    border-radius: 999px;
    background: var(--color-logo);
    color: #FFFFFF;
    box-shadow: var(--shadow-2);
  }
  .advisory-fab__count {
    position: absolute;
    right: -2px;
    top: -2px;
    min-width: 20px;
    border-radius: 999px;
    background: var(--color-tertiary);
    color: var(--color-on-tertiary);
    font-size: 11px;
    font-weight: 700;
    line-height: 20px;
    text-align: center;
  }
  .drawer-scrim { position: fixed; inset: 0; z-index: 60; border: 0; background: rgba(12, 40, 30, 0.35); }
  .drawer-panel {
    position: fixed;
    right: 0;
    top: 0;
    z-index: 61;
    display: flex;
    height: 100vh;
    width: min(92vw, 380px);
    flex-direction: column;
    background: var(--color-surface-container-low);
    box-shadow: var(--shadow-2);
  }
  .drawer-head {
    border-radius: 0 0 24px 24px;
    background: var(--color-logo);
    padding: 20px;
    color: #FFFFFF;
  }
  .drawer-head .rail-kicker,
  .drawer-head .rail-title { color: #FFFFFF; }
  .drawer-head .icon-btn { border-color: rgba(255, 255, 255, 0.45); color: #FFFFFF; }
  @media (max-width: 640px) { .drawer-panel { width: 100vw; } }
```

- [ ] **Step 5: Give content breathing room**

In `Shell.tsx`, change the content wrapper from `max-w-[1680px]` to `max-w-[1320px]`.

Add to `.page-head` in `index.css`:

```css
  margin-bottom: 32px;
```

### Task 7: Verify without committing

- [ ] **Step 1: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds; chunk-size warning is acceptable.

- [ ] **Step 2: Role check**

Sign in as `farmer@progeny.local` / `DemoPass123!`. Confirm `/`, `/fields`, `/recommendations`, `/crops`, `/production`, `/irrigation`, `/notifications` render, and `/settings`, `/devices`, `/activity` redirect to `/`.

Sign in as `operator@progeny.local` / `DemoPass123!`. Confirm technician navigation includes devices, activity, and settings.

- [ ] **Step 3: Drawer check**

Click the floating button. Confirm the drawer opens, default tab is Ask for farmer and Advice for technician, `Escape` closes it, backdrop closes it, and focus returns to the floating button.

- [ ] **Step 4: Visual and accessibility check**

At 1440, 900 and 390 px, confirm no horizontal overflow, Arial is the rendered body font, the logo is green, images are visible behind a light wash, and axe reports 0 violations.

**Leave changes uncommitted.** The user explicitly requires all work to remain uncommitted in the working directory; do not run `git add` or `git commit` for this plan.
