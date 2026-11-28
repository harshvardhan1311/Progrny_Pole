# Farmer Crop Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> This document describes the implemented state. Code snippets are copied from the current source so a reader can reproduce the pages and verify them without creating a commit.

**Goal:** Replace the single tabbed Crop Management page with four clear pages: Fields, Crop Health & Recommendations, Crop Management, and Production Records.

**Architecture:** Each page owns one resource and one primary action. Existing endpoints and role gates remain unchanged; recommendations call the existing rule endpoint. The Shell from the first plan supplies farmer/technician navigation, while these pages focus only on crop workflow. The backend scopes every farmer-facing record query to the user's `farm_id`, and the rule engine returns a null score when there are no core readings.

**Tech Stack:** React 19, TypeScript, existing `useResource`/`api` helpers, existing UI components, Recharts wrapper `BarPanel`.

---

## File structure

- Modify `frontend/src/pages/Crops.tsx` — registered crops and stage timeline only.
- Create `frontend/src/pages/Production.tsx` — harvest log and record-harvest modal.
- Create `frontend/src/pages/Recommendations.tsx` — crop-health summary and suitability ranking.
- Create `frontend/src/pages/Fields.tsx` — field cards, profile, and irrigation/alert snapshot.
- Modify `frontend/src/App.tsx` and `frontend/src/lib/role.ts` — add the three routes and keep them in both role allowlists.
- Backend behavior lives in `backend/app/routers/agriculture.py`, `backend/app/routers/core.py`, and `backend/app/engine/recommend.py`; regression coverage is in `backend/tests/test_platform.py`.
- Test: frontend build; backend tests; browser DOM checks at 1440/900/390. Leave everything uncommitted.

## Tasks

### Task 1: Rewrite Crops as Crop Management only

**Files:**
- Modify: `frontend/src/pages/Crops.tsx`

- [ ] **Step 1: Replace the file with the current crop-only page**

Use `write` to replace `frontend/src/pages/Crops.tsx` with:

```tsx
import { useEffect, useState, type FormEvent } from 'react'
import { Sprout } from 'lucide-react'
import { Badge, Card, EmptyState, Field, Modal, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, toNumber } from '../lib/utils'

const STAGES = ['sowing', 'germination', 'vegetative', 'flowering', 'fruiting', 'harvesting']
const today = new Date().toISOString().slice(0, 10)

export function Crops() {
  const { toast, fields, selectedField, status } = useApp()
  const crops = useResource<any>('/api/crops', [], 15000)
  const [fieldFilter, setFieldFilter] = useState('')
  const [showCrop, setShowCrop] = useState(false)
  const [newStage, setNewStage] = useState<{ id: number; stage: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const defaultCropForm = () => ({
    field_id: selectedField || (fields[0]?.id != null ? String(fields[0].id) : ''),
    name: '', variety: '', area_ha: '0', sowing_date: today, expected_harvest: '', stage: 'sowing', method: 'natural farming',
  })
  const [cropForm, setCropForm] = useState(() => defaultCropForm())
  const visibleCrops = (crops.data?.items ?? []).filter((crop: any) => !fieldFilter || String(crop.field_id) === fieldFilter)

  useEffect(() => {
    if (!selectedField) return
    setCropForm((form) => (form.field_id === String(selectedField) ? form : { ...form, field_id: String(selectedField) }))
  }, [selectedField])

  const openCropModal = () => { setCropForm(defaultCropForm()); setShowCrop(true) }

  const addCrop = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const fieldId = Number(cropForm.field_id)
    if (!cropForm.field_id || !Number.isFinite(fieldId) || fieldId <= 0) { toast('Choose a field first.', 'error'); return }
    setBusy(true)
    try {
      await api.post('/api/crops', {
        ...cropForm, field_id: fieldId, area_ha: toNumber(cropForm.area_ha),
        sowing_date: cropForm.sowing_date || null, expected_harvest: cropForm.expected_harvest || null,
        variety: cropForm.variety || undefined, inputs: {},
      })
      toast('Crop registered.', 'success'); setCropForm(defaultCropForm()); setShowCrop(false); crops.reload()
    } catch (error) { toast((error as Error).message, 'error') }
    finally { setBusy(false) }
  }

  const setStage = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !newStage) return
    setBusy(true)
    try {
      await api.patch(`/api/crops/${newStage.id}`, { stage: newStage.stage })
      toast('Growth stage updated.', 'success'); setNewStage(null); crops.reload()
    } catch (error) { toast((error as Error).message, 'error') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader
        title="Crop Management"
        subtitle="Registered crops and growth stages entered by your team. Stages are records, not sensor-inferred predictions."
        visual="/images/tractor-wheat-field.jpg"
        actions={<><SourceTag source={status?.source} /><button className="btn-primary" onClick={openCropModal}>Add crop</button></>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select className="input w-56" aria-label="Filter crops by field" value={fieldFilter} onChange={(e) => setFieldFilter(e.target.value)}>
          <option value="">All fields</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
        </select>
      </div>
      <ResourceView state={crops}>{(data) => <>
        <div className="grid-kpi">
          <Card><p className="label">Registered crops</p><p className="text-2xl font-semibold">{visibleCrops.length}</p></Card>
          <Card><p className="label">Active crops</p><p className="text-2xl font-semibold">{visibleCrops.filter((c: any) => c.status === 'active').length}</p></Card>
          <Card><p className="label">Cultivated area</p><p className="text-2xl font-semibold">{fmt.number(visibleCrops.reduce((sum: number, c: any) => sum + Number(c.area_ha ?? 0), 0), 2)} ha</p></Card>
        </div>
        <div className="mt-4 space-y-3">
          {visibleCrops.length === 0 ? <EmptyState title="No crops registered" message="Add a crop to start this field calendar." /> : visibleCrops.map((crop: any) => {
            const stageIndex = Math.max(0, STAGES.indexOf(String(crop.stage ?? 'sowing')))
            return <Card key={crop.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{crop.name} <span className="text-sm font-normal text-muted">{crop.variety}</span></p>
                  <p className="text-xs text-muted">Field {crop.field_id} · {fmt.number(crop.area_ha, 2)} ha · {crop.method} · sown {fmt.date(crop.sowing_date)}</p>
                </div>
                <div className="flex items-center gap-2"><Badge value={crop.status} /><button className="btn-outline py-1 text-xs" onClick={() => setNewStage({ id: crop.id, stage: crop.stage })}>Update stage</button></div>
              </div>
              <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {STAGES.map((stage, index) => <li key={stage} aria-current={index === stageIndex ? 'step' : undefined} className={`rounded-2xl border p-2 text-center text-xs font-semibold capitalize ${index <= stageIndex ? 'border-forest bg-forest/10 text-primary-dark' : 'border-line bg-canvas text-muted'}`}>{stage}</li>)}
              </ol>
            </Card>
          })}
        </div>
        <p className="mt-3 text-xs text-muted">{data.items.length} total crops in the database.</p>
      </>}</ResourceView>

      <Modal open={showCrop} title="Add a crop" onClose={() => setShowCrop(false)}>
        <form className="space-y-3" onSubmit={addCrop}>
          <Field label="Field"><select className="input" required value={cropForm.field_id} onChange={(e) => setCropForm({ ...cropForm, field_id: e.target.value })}><option value="">Choose a field</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Crop"><input className="input" required value={cropForm.name} onChange={(e) => setCropForm({ ...cropForm, name: e.target.value })} /></Field>
            <Field label="Variety"><input className="input" value={cropForm.variety} onChange={(e) => setCropForm({ ...cropForm, variety: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Area (ha)"><input className="input" type="number" min="0" step="any" value={cropForm.area_ha} onChange={(e) => setCropForm({ ...cropForm, area_ha: e.target.value })} /></Field>
            <Field label="Stage"><select className="input" value={cropForm.stage} onChange={(e) => setCropForm({ ...cropForm, stage: e.target.value })}>{STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}</select></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sowing date"><input className="input" type="date" value={cropForm.sowing_date} onChange={(e) => setCropForm({ ...cropForm, sowing_date: e.target.value })} /></Field>
            <Field label="Expected harvest"><input className="input" type="date" value={cropForm.expected_harvest} onChange={(e) => setCropForm({ ...cropForm, expected_harvest: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-outline" onClick={() => setShowCrop(false)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={busy}><Sprout className="h-4 w-4" /> Add crop</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(newStage)} title="Update growth stage" onClose={() => setNewStage(null)}>
        <form className="space-y-3" onSubmit={setStage}>
          <Field label="Stage"><select className="input" value={newStage?.stage ?? 'sowing'} onChange={(e) => setNewStage(newStage && { ...newStage, stage: e.target.value })}>{STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}</select></Field>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-outline" onClick={() => setNewStage(null)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={busy}>Save stage</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
```

Key behavior: `defaultCropForm()` reads the selected field as a string, the `useEffect` follows later `selectedField` changes, opening and successfully submitting the modal reset the form, an empty field id is rejected before posting, and the current stage gets `aria-current="step"` in the timeline.

- [ ] **Step 2: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

### Task 2: Add Production Records page

**Files:**
- Create: `frontend/src/pages/Production.tsx`

- [ ] **Step 1: Create the page with the current harvest log and modal**

Create `frontend/src/pages/Production.tsx` with:

```tsx
import { useEffect, useState, type FormEvent } from 'react'
import { BarPanel } from '../components/charts'
import { Card, ErrorBox, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, toNumber } from '../lib/utils'

const today = new Date().toISOString().slice(0, 10)

export function Production() {
  const { toast, fields, selectedField, status } = useApp()
  const crops = useResource<any>('/api/crops', [], 15000)
  const production = useResource<any>('/api/production', [], 15000)
  const [fieldFilter, setFieldFilter] = useState('')
  const [showHarvest, setShowHarvest] = useState(false)
  const [busy, setBusy] = useState(false)
  const defaultHarvestForm = () => ({
    field_id: selectedField || (fields[0]?.id != null ? String(fields[0].id) : ''),
    crop_id: '', harvest_date: today, quantity_kg: '', quality_grade: '', storage: '',
  })
  const [harvestForm, setHarvestForm] = useState(() => defaultHarvestForm())
  const visibleProduction = ((production.data?.items ?? []) as any[]).filter((row) => !fieldFilter || String(row.field_id) === fieldFilter)
  const formCrops = (crops.data?.items ?? []).filter((crop: any) => String(crop.field_id) === String(harvestForm.field_id))
  const cropLabel = (row: any) => crops.error
    ? 'Crop name unavailable'
    : (crops.data?.items ?? []).find((crop: any) => crop.id === row.crop_id)?.name ?? `Field ${row.field_id}`

  useEffect(() => {
    if (!selectedField) return
    setHarvestForm((form) => (form.field_id === String(selectedField)
      ? form
      : { ...form, field_id: String(selectedField), crop_id: '' }))
  }, [selectedField])

  const openHarvestModal = () => { setHarvestForm(defaultHarvestForm()); setShowHarvest(true) }

  const addHarvest = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const fieldId = Number(harvestForm.field_id)
    if (!harvestForm.field_id || !Number.isFinite(fieldId) || fieldId <= 0) { toast('Choose a field first.', 'error'); return }
    setBusy(true)
    try {
      await api.post('/api/production', {
        field_id: fieldId,
        crop_id: harvestForm.crop_id ? Number(harvestForm.crop_id) : null,
        harvest_date: harvestForm.harvest_date,
        quantity_kg: toNumber(harvestForm.quantity_kg),
        quality_grade: harvestForm.quality_grade || null,
        storage: harvestForm.storage, note: '',
      })
      toast('Harvest record saved.', 'success'); setHarvestForm(defaultHarvestForm()); setShowHarvest(false); production.reload()
    } catch (error) { toast((error as Error).message, 'error') }
    finally { setBusy(false) }
  }

  const productionByCrop = Object.entries(visibleProduction.reduce<Record<string, number>>((acc, row) => {
    const name = cropLabel(row)
    acc[name] = (acc[name] ?? 0) + Number(row.quantity_kg ?? 0)
    return acc
  }, {})).map(([crop, kg]) => ({ crop, kg: Math.round(kg * 10) / 10 }))

  return (
    <div>
      <PageHeader
        title="Production Records"
        subtitle="Harvest quantities entered by your team. The platform does not generate yield claims."
        visual="/images/apple-orchard-drip.jpg"
        actions={<><SourceTag source={status?.source} /><button className="btn-primary" onClick={openHarvestModal}>Record harvest</button></>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select className="input w-56" aria-label="Filter harvest records by field" value={fieldFilter} onChange={(e) => setFieldFilter(e.target.value)}>
          <option value="">All fields</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
        </select>
      </div>
      {crops.error && <div className="mb-4 space-y-2">
        <ErrorBox message={`Crop names could not be loaded: ${crops.error}`} retry={crops.reload} />
        <p className="text-xs text-muted">Crop names are unavailable; records are labelled “Crop name unavailable” until the list loads.</p>
      </div>}
      <ResourceView state={production}>{(data) => <>
        <div className="grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-2">Harvest quantity by crop (kg)</h2><BarPanel data={productionByCrop} xKey="crop" yKey="kg" unit="kg" /></Card>
          <Card>
            <h2 className="section-title mb-2">Recording notes</h2>
            <p className="text-sm text-muted">Enter the quantity you actually harvested. No forecast, target or sensor-derived yield is generated here.</p>
            <p className="mt-3 text-xs text-muted">{data.note}</p>
          </Card>
        </div>
        <Card className="mt-4"><h2 className="section-title mb-3">Harvest log</h2>
          <SimpleTable columns={[
            { key: 'harvest_date', label: 'Harvest date', render: (r) => fmt.date(r.harvest_date) },
            { key: 'crop_id', label: 'Crop', render: (r) => cropLabel(r) },
            { key: 'quantity_kg', label: 'kg', render: (r) => fmt.number(r.quantity_kg, 1) },
            { key: 'quality_grade', label: 'Grade' },
            { key: 'storage', label: 'Storage' },
            { key: 'source', label: 'Source', render: (r) => <SourceTag source={r.source} /> },
          ]} rows={visibleProduction} empty="No harvest records entered." />
        </Card>
      </>}</ResourceView>

      <Modal open={showHarvest} title="Record a harvest" onClose={() => setShowHarvest(false)}>
        <form className="space-y-3" onSubmit={addHarvest}>
          <Field label="Field"><select className="input" required value={harvestForm.field_id} onChange={(e) => setHarvestForm({ ...harvestForm, field_id: e.target.value, crop_id: '' })}><option value="">Choose a field</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}</select></Field>
          <Field label="Crop" hint={crops.error ? 'Crop names are unavailable; retry from the page notice before linking a crop.' : undefined}><select className="input" value={harvestForm.crop_id} onChange={(e) => setHarvestForm({ ...harvestForm, crop_id: e.target.value })}>
            <option value="">Not linked to a registered crop</option>{formCrops.map((crop: any) => <option key={crop.id} value={crop.id}>{crop.name}</option>)}
          </select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Harvest date"><input className="input" type="date" required value={harvestForm.harvest_date} onChange={(e) => setHarvestForm({ ...harvestForm, harvest_date: e.target.value })} /></Field>
            <Field label="Quantity (kg)"><input className="input" type="number" min="0.1" step="any" required value={harvestForm.quantity_kg} onChange={(e) => setHarvestForm({ ...harvestForm, quantity_kg: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quality grade"><input className="input" value={harvestForm.quality_grade} onChange={(e) => setHarvestForm({ ...harvestForm, quality_grade: e.target.value })} /></Field>
            <Field label="Storage"><input className="input" value={harvestForm.storage} onChange={(e) => setHarvestForm({ ...harvestForm, storage: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-muted">This quantity is your entered record. The platform does not generate yield claims.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-outline" onClick={() => setShowHarvest(false)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={busy}>Save harvest</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
```

Key behavior: `defaultHarvestForm()` seeds a string field id, the `useEffect` clears `crop_id` when `selectedField` changes, `formCrops` only lists crops on the selected field, empty field ids are rejected, opening and successful submission reset the form, and a failed crop-list load shows an `ErrorBox` with neutral crop labels. The Crop select has no redundant `aria-label`, and all copy states that quantities are entered records rather than generated yield claims.

- [ ] **Step 2: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

### Task 3: Add Crop Health & Recommendations page

**Files:**
- Create: `frontend/src/pages/Recommendations.tsx`

- [ ] **Step 1: Create the page with the current failure and null-score handling**

Create `frontend/src/pages/Recommendations.tsx` with:

```tsx
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { TrendingUp } from 'lucide-react'
import { Badge, Card, EmptyState, ErrorBox, Field, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'

export function Recommendations() {
  const { fields, status, toast } = useApp()
  const cropHealth = useResource<any>('/api/crop-health', [], 30000)
  const weather = useResource<any>('/api/weather?hours=24', [], 30000)
  const [inputs, setInputs] = useState({ field_id: '', soil_ph: '', soil_moisture: '', temperature: '', humidity: '' })
  const [recommendations, setRecommendations] = useState<any[] | null>(null)
  const [rankingError, setRankingError] = useState('')
  const [insufficientInputs, setInsufficientInputs] = useState(false)
  const [busy, setBusy] = useState(false)
  const shownWeatherError = useRef('')

  useEffect(() => {
    if (!weather.error) { shownWeatherError.current = ''; return }
    if (shownWeatherError.current === weather.error) return
    shownWeatherError.current = weather.error
    toast(`Weather observations could not be loaded: ${weather.error}`, 'error')
  }, [weather.error, toast])

  const changeInput = (key: keyof typeof inputs, value: string) => {
    setInputs((current) => ({ ...current, [key]: value }))
    setRecommendations(null)
    setRankingError('')
    setInsufficientInputs(false)
  }

  const evaluate = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setInsufficientInputs(Object.values(inputs).every((value) => !String(value).trim()))
    setBusy(true)
    try {
      const payload: Record<string, unknown> = {
        field_id: inputs.field_id ? Number(inputs.field_id) : null,
        soil_ph: inputs.soil_ph ? Number(inputs.soil_ph) : null,
        soil_moisture: inputs.soil_moisture ? Number(inputs.soil_moisture) : null,
        temperature: inputs.temperature ? Number(inputs.temperature) : null,
        humidity: inputs.humidity ? Number(inputs.humidity) : null,
      }
      const result = await api.post<{ items: any[] }>('/api/recommendations/evaluate', payload)
      setRecommendations(result.items)
      setRankingError('')
    } catch (error) {
      const message = (error as Error).message
      setRecommendations([])
      setRankingError(message)
      toast(message, 'error')
    }
    finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader
        title="Crop Health & Recommendations"
        subtitle="Current field conditions and crop suitability from configured rules. This is guidance, not a yield promise or disease diagnosis."
        visual="/images/wheat-plants-closeup.webp"
        actions={<SourceTag source={status?.source} />}
      />
      <ResourceView state={cropHealth}>{(health) => <Card>
        <h2 className="section-title mb-3">Field health today</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><p className="label">Weather risk</p><Badge value={health.risk?.level ?? 'unknown'} /></div>
          <div><p className="label">Rule basis</p><p className="text-sm">{health.risk?.basis ?? 'No current risk record'}</p></div>
          <div><p className="label">Image model</p><Badge value={health.model_status ?? 'MODEL_UNAVAILABLE'} /></div>
        </div>
        <p className="mt-3 text-sm text-muted">{health.risk?.explanation ?? 'No elevated weather-derived risk is currently recorded.'}</p>
        <p className="mt-2 text-xs text-muted">Risk is weather-derived. It is not image confirmation, and no disease label is generated without a connected model and expert verification.</p>
      </Card>}</ResourceView>
      <div className="mt-4 grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <h2 className="section-title mb-3">Check suitability</h2>
          <form className="space-y-3" onSubmit={evaluate} aria-busy={busy}>
            <fieldset disabled={busy} className="space-y-3">
              <Field label="Field" hint="Leaving readings blank uses the latest stored soil record where available">
                <select className="input" value={inputs.field_id} onChange={(e) => changeInput('field_id', e.target.value)}>
                  <option value="">Stored field context</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
                </select>
              </Field>
              {([['soil_ph', 'Soil pH'], ['soil_moisture', 'Soil moisture %'], ['temperature', 'Temperature °C'], ['humidity', 'Humidity %']] as const).map(([key, label]) =>
                <Field key={key} label={label}><input className="input" type="number" step="any" value={inputs[key]} onChange={(e) => changeInput(key, e.target.value)} placeholder="optional" /></Field>)}
            </fieldset>
            <button className="btn-primary w-full" type="submit" disabled={busy}><TrendingUp className="h-4 w-4" /> Check crops</button>
          </form>
        </Card>
        <Card>{recommendations === null
          ? <EmptyState title="No ranking yet" message="Choose a field or enter readings, then check crops. Every result explains the rules used." />
          : insufficientInputs && !rankingError
            ? <EmptyState title="Insufficient data" message="Choose a field or enter at least one reading before checking crop suitability. No suitability score is shown without input data." />
            : <div className="space-y-3">{recommendations.length === 0
            ? <EmptyState title="Ranking unavailable" message={rankingError || 'The rule service could not rank crops with the available information.'} />
            : recommendations.map((item) => <article key={item.crop} className="rounded-2xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{item.crop}</p>
                {item.suitability_score == null
                  ? <span className="badge-neutral">Not scored — insufficient data</span>
                  : <Badge value={item.suitability_score >= 75 ? 'OK' : item.suitability_score >= 50 ? 'WARNING' : 'CRITICAL'} label={`${item.suitability_score}% suitability`} />}
              </div>
              <p className="mt-1 text-xs text-muted">{item.explanation}</p>
              <p className="mt-1 text-sm">{item.irrigation_suggestion}</p>
              <p className="mt-1 text-xs">Water need: {item.water_requirement_estimate} · {item.natural_input_suggestion}</p>
              {item.missing_information.length > 0 && <p className="mt-1 text-xs text-on-tertiary-container">Missing: {item.missing_information.join(', ')}</p>}
              <p className="mt-1 text-xs text-muted">{item.caveat}</p>
            </article>)}</div>}
        </Card>
      </div>
      {weather.error
        ? <div className="mt-4"><ErrorBox message={`Weather observations could not be loaded: ${weather.error}`} retry={weather.reload} /></div>
        : <p className="mt-4 text-xs text-muted">Local weather observations: {weather.data?.observations?.length ?? 0}. No forecast is invented when a provider is not configured.</p>}
    </div>
  )
}
```

Key behavior: weather load failures are shown once as a toast and persistently as an `ErrorBox` with retry; any input change clears the old ranking and error; the form uses `aria-busy` plus a disabled `fieldset` while `busy`; a null `suitability_score` renders “Not scored — insufficient data” instead of a percentage; evaluation failures set `rankingError`, show the message in the ranking panel, and toast it. With no inputs at all, the panel shows an insufficient-data empty state, never a zero-percentage score.

- [ ] **Step 2: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

### Task 4: Add Fields page

**Files:**
- Create: `frontend/src/pages/Fields.tsx`

- [ ] **Step 1: Create the page with profile and field snapshot**

Create `frontend/src/pages/Fields.tsx` with:

```tsx
import { Sparkles } from 'lucide-react'
import { Badge, Card, EmptyState, ErrorBox, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Fields() {
  const { fields, selectedField, setSelectedField, status } = useApp()
  const profile = useResource<any>(selectedField ? `/api/fields/${selectedField}/profile` : null)
  const irrigation = useResource<any>(selectedField ? '/api/irrigation/recommendations' : null, [], 15000)
  const alerts = useResource<any>(selectedField ? '/api/alerts?limit=50' : null, [], 15000)

  const zoneRows = Array.isArray(irrigation.data?.items) ? irrigation.data.items : []
  const fieldZones = zoneRows.filter((item: any) => String(item.zone?.field_id) === String(selectedField))
  const blockedZones = fieldZones.filter((item: any) => item.decision?.safety_blocked)
  const heldZones = fieldZones.filter((item: any) => item.decision && !item.decision.allow && !item.decision.safety_blocked)
  const readyZones = fieldZones.filter((item: any) => item.decision?.allow)
  const zoneWord = (count: number) => `zone${count === 1 ? '' : 's'}`
  const ruleState = fieldZones.length === 0
    ? 'No irrigation zones configured for this field.'
    : blockedZones.length > 0
      ? `${blockedZones.length} ${zoneWord(blockedZones.length)} held by PLC safety interlocks; web requests cannot bypass them.`
      : heldZones.length > 0
        ? `${heldZones.length} ${zoneWord(heldZones.length)} held by rule checks, not by an interlock.`
        : readyZones.length === fieldZones.length
          ? 'All zones pass the current rule checks; a request still needs operator confirmation.'
          : `${readyZones.length} of ${fieldZones.length} ${zoneWord(fieldZones.length)} pass the current rule checks.`
  const alertRows = Array.isArray(alerts.data?.items) ? alerts.data.items : []
  const latestAlert = alertRows.find((item: any) => String(item.field_id) === String(selectedField))

  const askAboutNewField = () => {
    window.dispatchEvent(new CustomEvent('progeny:ask-advisor', {
      detail: { question: 'How do I register a new field?' },
    }))
  }

  return (
    <div>
      <PageHeader
        title="My Fields"
        subtitle="Where your crops, soil readings and irrigation records belong. Select a field to see its current profile."
        visual="/images/saffron-rajmash-intercrop.webp"
        actions={<><SourceTag source={status?.source} /><button className="btn-outline" onClick={askAboutNewField}><Sparkles className="h-4 w-4" aria-hidden /> Need a new field?</button></>}
      />
      {fields.length === 0
        ? <EmptyState title="No fields assigned" message="Ask your administrator to register a field. The help assistant can explain the process." />
        : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {fields.map((field) => {
            const active = String(field.id) === String(selectedField)
            return <button key={field.id} onClick={() => setSelectedField(String(field.id))} aria-pressed={active} className={`sheet p-5 text-left ${active ? 'border-forest' : ''}`}>
              <p className="font-semibold">{field.name}</p>
              <p className="mt-1 text-xs text-muted">{field.code} · {fmt.number(field.area_ha, 2)} ha</p>
              <p className="mt-3 text-xs text-muted">{active ? 'Selected' : 'Select this field'}</p>
            </button>
          })}
        </div>}
      <Card className="mt-4">
        <h2 className="section-title mb-2">Selected field profile</h2>
        {selectedField ? <ResourceView state={profile}>
          {(data) => {
            const soilRows = Array.isArray(data.soil) ? data.soil : []
            const latestSoil = soilRows[soilRows.length - 1]
            return <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="label">Field</p><p className="text-sm">{data.field?.name ?? '—'}</p></div>
              <div><p className="label">Indicative pH</p><p className="text-sm">{fmt.number(latestSoil?.ph, 2)}</p></div>
              <div><p className="label">Soil moisture</p><p className="text-sm">{fmt.number(latestSoil?.moisture, 1)}%</p></div>
              <div><p className="label">Latest reading</p><p className="text-sm">{fmt.date(latestSoil?.ts)}</p></div>
            </div>
          }}
        </ResourceView> : <p className="mt-3 text-xs text-muted">Select a field above to load its profile.</p>}
      </Card>
      <Card className="mt-4">
        <h2 className="section-title mb-2">Irrigation &amp; alerts for this field</h2>
        {selectedField ? <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="label">Zones &amp; rule state (records)</p>
            {irrigation.error
              ? <ErrorBox message={`Could not load irrigation rules: ${irrigation.error}`} retry={irrigation.reload} />
              : irrigation.loading && !irrigation.data
                ? <p className="mt-1 text-sm text-muted">Loading zone rules…</p>
                : <><p className="mt-1 text-sm">{fieldZones.length} configured {zoneWord(fieldZones.length)}</p><p className="mt-1 text-xs text-muted">{ruleState}</p></>}
          </div>
          <div>
            <p className="label">Latest field alert (record)</p>
            {alerts.error
              ? <ErrorBox message={`Could not load alerts: ${alerts.error}`} retry={alerts.reload} />
              : alerts.loading && !alerts.data
                ? <p className="mt-1 text-sm text-muted">Loading alerts…</p>
                : latestAlert
                  ? <div className="mt-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{latestAlert.title}</span><Badge value={latestAlert.severity} /></div>
                    <p className="mt-1 text-xs text-muted">{fmt.date(latestAlert.created_at)} · {latestAlert.message}</p>
                  </div>
                  : <p className="mt-1 text-sm text-muted">No alert recorded for this field.</p>}
          </div>
        </div> : <p className="mt-3 text-xs text-muted">Select a field above to load its irrigation and alert records.</p>}
        <p className="mt-3 text-xs text-muted">These are stored rules and alert records, not proof that water was pumped or that the PLC executed a command. The PLC retains final safety authority.</p>
      </Card>
      <p className="mt-4 text-xs text-muted">Fields are registered by an administrator. The assistant can explain “How do I register a new field?” without changing your permissions.</p>
    </div>
  )
}
```

Key behavior: “Need a new field?” dispatches `progeny:ask-advisor`; the soil snapshot uses the last row of the oldest-first `data.soil` array; and the irrigation/alerts card shows zone rule state and the most recent field alert (with `ErrorBox` retry on either load failure), explicitly framed as records rather than proof of PLC action.

- [ ] **Step 2: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

### Task 5: Wire routes and role gating

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/lib/role.ts`

- [ ] **Step 1: Add the imports**

`frontend/src/App.tsx` imports the new pages alongside the existing ones:

```tsx
import { Fields } from './pages/Fields'
import { Production } from './pages/Production'
import { Recommendations } from './pages/Recommendations'
```

- [ ] **Step 2: Add the routes**

Inside `<Routes>`, the current routes are:

```tsx
<Route path="/fields" element={<Fields />} />
<Route path="/recommendations" element={<Recommendations />} />
<Route path="/crops" element={<Crops />} />
<Route path="/production" element={<Production />} />
```

Keep `/crops`; it now renders crop management only. `allowedPath` gates these paths in both role allowlists:

```ts
const FARMER_PATHS = new Set([
  '/', '/fields', '/recommendations', '/crops', '/production', '/irrigation', '/notifications',
])

const TECHNICIAN_PATHS = new Set([
  '/', '/field-monitoring', '/irrigation', '/crop-health', '/intrusion', '/weather',
  '/fields', '/recommendations', '/crops', '/production', '/jeevamrit', '/analytics',
  '/devices', '/notifications', '/activity', '/settings', '/soil', '/field-identity',
])
```

- [ ] **Step 3: Build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

### Task 6: Confirm backend scoping and null-score behavior

These backend pieces are already in place; the snippets below are the reference state, not a request to change them.

**Files:**
- `backend/app/routers/agriculture.py`
- `backend/app/routers/core.py`
- `backend/app/engine/recommend.py`
- `backend/tests/test_platform.py`

- [ ] **Step 1: Check farm scoping in `agriculture.py`**

```python
def _visible_field_ids(db: Session, user: dict) -> list[int]:
    query = db.query(Field.id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    return [row[0] for row in query.all()]


def _require_field(db: Session, user: dict, field_id: int) -> Field:
    query = db.query(Field).filter(Field.id == field_id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    field = query.first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")
    return field


def _scope_field_query(query, column, db: Session, user: dict):
    if user["role"] == "farmer":
        return query.filter(column.in_(_visible_field_ids(db, user)))
    return query


@router.get("/api/crops")
def crops(user: Farmer, db: Session = Depends(get_db), field_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(Crop), Crop.field_id, db, user)
    if field_id:
        query = query.filter(Crop.field_id == field_id)
    return {"items": many(query.order_by(Crop.created_at.desc()).all())}


@router.post("/api/crops", status_code=201)
def add_crop(payload: CropCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    _require_field(db, user, payload.field_id)
    row = Crop(**payload.model_dump(), source="operator")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "crop.register", row.name, payload.model_dump())
    return serialize(row)


@router.patch("/api/crops/{crop_id}")
def update_crop(crop_id: int, payload: dict, user: Farmer, db: Session = Depends(get_db)) -> dict:
    row = db.query(Crop).filter(Crop.id == crop_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Crop not found")
    if user["role"] == "farmer" and row.field_id not in _visible_field_ids(db, user):
        raise HTTPException(status_code=404, detail="Crop not found")
    for key in ("stage", "status", "variety", "area_ha", "inputs", "expected_harvest"):
        if key in payload:
            setattr(row, key, payload[key])
    db.commit()
    audit(db, user["email"], "crop.update", str(crop_id), payload)
    return serialize(row)


@router.get("/api/production")
def production(user: Farmer, db: Session = Depends(get_db), crop_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(Production), Production.field_id, db, user)
    if crop_id:
        query = query.filter(Production.crop_id == crop_id)
    return {"items": many(query.order_by(Production.harvest_date.desc()).all()),
            "note": "Quantities are operator-entered or demo records, never generated yield claims."}


@router.post("/api/production", status_code=201)
def add_production(payload: ProductionCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    _require_field(db, user, payload.field_id)
    if payload.crop_id is not None and not db.query(Crop).filter(
        Crop.id == payload.crop_id, Crop.field_id == payload.field_id
    ).first():
        raise HTTPException(status_code=422, detail="Crop does not belong to this field")
    row = Production(**payload.model_dump(), source="operator")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "production.record", str(row.crop_id), payload.model_dump())
    return serialize(row)
```

The recommendation endpoint rejects another farm's field and only fills missing readings from a soil record on that field:

```python
@router.post("/api/recommendations/evaluate")
def evaluate(payload: dict, user: Farmer, db: Session = Depends(get_db)) -> dict:
    inputs = dict(payload)
    if payload.get("field_id"):
        try:
            field_id = int(payload["field_id"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Invalid field_id")
        _require_field(db, user, field_id)
        record = db.query(SoilRecord).filter(SoilRecord.field_id == field_id)\
            .order_by(SoilRecord.ts.desc()).first()
        if record:
            inputs = {
                "soil_ph": record.ph if inputs.get("soil_ph") is None else inputs["soil_ph"],
                "soil_moisture": record.moisture if inputs.get("soil_moisture") is None else inputs["soil_moisture"],
                "temperature": record.temperature if inputs.get("temperature") is None else inputs["temperature"],
                "humidity": record.humidity if inputs.get("humidity") is None else inputs["humidity"],
            }
    return {"items": rank_crops(inputs), "engine": "rules-v1", "guarantee": False,
            "source": "demo" if settings.demo_mode else "field records"}
```

- [ ] **Step 2: Check the field-profile scope in `core.py`**

```python
@router.get("/api/fields/{field_id}/profile")
def field_profile(field_id: int, user: Farmer, db: Session = Depends(get_db)) -> dict:
    """360-degree digital identity assembled from persistent records."""
    query = db.query(Field).filter(Field.id == field_id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    field = query.first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")
    soil = db.query(SoilRecord).filter(SoilRecord.field_id == field_id).order_by(SoilRecord.ts).all()
    crops = db.query(Crop).filter(Crop.field_id == field_id).order_by(Crop.created_at.desc()).all()
    events = db.query(IrrigationEvent).filter(IrrigationEvent.field_id == field_id)\
        .order_by(IrrigationEvent.started_at.desc()).limit(100).all()
    production = db.query(Production).filter(Production.field_id == field_id)\
        .order_by(Production.harvest_date.desc()).all()
    alerts = db.query(Alert).filter(Alert.field_id == field_id)\
        .order_by(Alert.created_at.desc()).limit(100).all()
    images = db.query(CropImage).filter(CropImage.field_id == field_id)\
        .order_by(CropImage.created_at.desc()).limit(50).all()
    devices = db.query(Device).filter(Device.field_id == field_id).all()
    return {
        "field": serialize(field),
        "nodes": many(devices),
        "soil": many(soil),
        "crops": many(crops),
        "irrigation": many(events),
        "production": many(production),
        "alerts": many(alerts),
        "images": many(images),
        "totals": {
            "litres": round(sum(event.litres for event in events), 1),
            "kwh": round(sum(event.kwh for event in events), 3),
```

`soil` is ordered oldest-first, which is why the Fields page reads the last row of the array.

- [ ] **Step 3: Check that absent readings produce null scores**

`backend/app/engine/recommend.py`:

```python
def _in_band(value: float | None, band: tuple[float, float]) -> bool | None:
    return None if value is None else band[0] <= value <= band[1]


def rank_crops(inputs: dict[str, Any]) -> list[dict[str, Any]]:
    """Return ranked crops with reasons, caveats and explicitly missing data."""
    ph = inputs.get("soil_ph")
    moisture = inputs.get("soil_moisture")
    temperature = inputs.get("temperature")
    humidity = inputs.get("humidity")
    missing = [name for name, value in {
        "soil pH": ph, "soil moisture": moisture, "temperature": temperature,
    }.items() if value is None]
    results: list[dict[str, Any]] = []
    for name, rule in CROP_RULES.items():
        checks = {
            "pH": _in_band(ph, rule["ph"]),
            "moisture": _in_band(moisture, rule["moisture"]),
            "temperature": _in_band(temperature, rule["temp"]),
        }
        known = [v for v in checks.values() if v is not None]
        # No core reading means no score at all; zero would imply a failed crop.
        score = round(sum(1 for v in known if v) / len(known) * 100) if known else None
        if humidity is not None and humidity > 85:
            caveat = "High humidity may raise disease risk; check weather alerts."
        else:
            caveat = "Field validation and local trials required before adoption."
        results.append({
            "crop": name,
            "suitability_score": score,
            "checks": checks,
            "water_requirement_estimate": rule["water"],
            "irrigation_suggestion": f"Keep soil moisture in {rule['moisture'][0]}–{rule['moisture'][1]}% band using the configured zone threshold.",
            "natural_input_suggestion": "Use verified jeevamrit batches; record the batch ID against this field.",
            "explanation": f"Bands used: pH {rule['ph'][0]}–{rule['ph'][1]}, moisture {rule['moisture'][0]}–{rule['moisture'][1]}%, temperature {rule['temp'][0]}–{rule['temp'][1]} °C.",
            "missing_information": missing,
            "caveat": caveat,
        })
    return sorted(results, key=lambda item: (
        item["suitability_score"] is None,
        -(item["suitability_score"] or 0),
        item["crop"],
    ))
```

- [ ] **Step 4: Check the regression tests**

`backend/tests/test_platform.py`:

```python
def test_recommendations_without_readings_are_unscored(client, admin_token):
    response = client.post("/api/recommendations/evaluate", json={}, headers=auth(admin_token))
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert items and all(item["suitability_score"] is None for item in items)
    assert all(item["missing_information"] for item in items)
```

```python
def test_farmer_records_scoped_to_assigned_farm(client, admin_token):
    farm = client.post("/api/farms", json={"name": "Scoping test farm"}, headers=auth(admin_token))
    assert farm.status_code == 201, farm.text
    field = client.post("/api/fields", json={
        "farm_id": farm.json()["id"], "code": "SCOPE-1", "name": "Scoping test field", "area_ha": 1,
    }, headers=auth(admin_token))
    assert field.status_code == 201, field.text
    other_field_id = field.json()["id"]
    other_crop = client.post("/api/crops", json={
        "field_id": other_field_id, "name": "Other farm crop", "area_ha": 1,
    }, headers=auth(admin_token))
    assert other_crop.status_code == 201, other_crop.text
    other_device = client.post("/api/devices", json={
        "device_id": "SCOPE-NODE", "kind": "node", "label": "Scoping test node", "field_id": other_field_id,
    }, headers=auth(admin_token))
    assert other_device.status_code == 201, other_device.text
    other_alert = client.post("/api/crop-health/risk", json={"field_id": other_field_id}, headers=auth(admin_token))
    assert other_alert.status_code == 201, other_alert.text
    other_image = client.post("/api/crop-images", params={"field_id": other_field_id},
                              files={"file": ("scope.jpg", b"not-an-image", "image/jpeg")},
                              headers=auth(admin_token))
    assert other_image.status_code == 201, other_image.text

    login = client.post("/api/auth/login", json={"email": "farmer@progeny.local", "password": "DemoPass123!"}).json()
    farmer_headers = auth(login["token"])
    assert client.get(f"/api/fields/{other_field_id}/profile", headers=farmer_headers).status_code == 404
    assert all(item["id"] != other_crop.json()["id"] for item in client.get("/api/crops", headers=farmer_headers).json()["items"])
    assert all(item.get("field_id") != other_field_id for item in client.get("/api/production", headers=farmer_headers).json()["items"])
    assert client.post("/api/crops", json={"field_id": other_field_id, "name": "Forbidden crop"}, headers=farmer_headers).status_code == 404
    assert client.post("/api/production", json={
        "field_id": other_field_id, "harvest_date": datetime.utcnow().isoformat() + "Z", "quantity_kg": 1,
    }, headers=farmer_headers).status_code == 404
    assert client.post("/api/recommendations/evaluate", json={"field_id": other_field_id}, headers=farmer_headers).status_code == 404
    assert all(item["device_id"] != "SCOPE-NODE" for item in client.get("/api/devices", headers=farmer_headers).json()["items"])
    assert all(item["device_id"] != "SCOPE-NODE" for item in client.get("/api/devices/health", headers=farmer_headers).json()["items"])
    assert all(item["id"] != other_alert.json()["alert"]["id"]
               for item in client.get("/api/alerts?limit=500", headers=farmer_headers).json()["items"])
    assert all(item["id"] != other_image.json()["id"]
               for item in client.get("/api/crop-health", headers=farmer_headers).json()["images"])
```

- [ ] **Step 5: Run the backend tests**

Run: `cd progeny-platform/backend && python -m pytest tests -q`  
Expected: all tests pass, including the two snippets above.

### Task 7: Verify without creating a commit

All work stays in the working tree. Do not create a commit at any point.

- [ ] **Step 1: Full frontend build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds; chunk-size warning is acceptable.

- [ ] **Step 2: Backend regression tests**

Run: `cd progeny-platform/backend && python -m pytest tests -q`  
Expected: all tests pass, including farm scoping and unscored recommendations.

- [ ] **Step 3: Browser check**

Visit `/fields`, `/recommendations`, `/crops`, and `/production` at 1440, 900, and 390 px. Confirm each has one primary action, no horizontal overflow, and a visible light image backdrop. On Fields, also confirm the irrigation/alerts card renders the selected field's records.

- [ ] **Step 4: Functional check**

As `farmer@progeny.local` / `DemoPass123!`: select a field, run crop suitability, add a crop, update a stage, and record a harvest. Confirm success toasts and refreshed tables/lists. Also check that:

  - Opening either form modal with no selected field shows “Choose a field” and rejects an empty field id.
  - A ranking with no readings shows “Insufficient data” and never a zero-percentage score; a failed evaluation shows the error in both a toast and the ranking panel.
  - A failed weather load shows a toast and a retryable `ErrorBox`.
  - “Need a new field?” opens the advisory drawer with the registration question.

- [ ] **Step 5: Leave changes uncommitted**

Keep the frontend, backend and plan edits in the working tree for final review. Do not create a commit.

---

### Post-review hardening (applied)

- [x] **Field-scoped forms and records**
  - `Crops.tsx` and `Production.tsx` define `defaultCropForm()` / `defaultHarvestForm()` with string field ids seeded from `selectedField` or the first assigned field, require “Choose a field”, and reject empty field ids before posting. Both reset the form on open and on success.
  - `Crops.tsx` follows later `selectedField` changes with a `useEffect`; `Production.tsx` does the same and clears `crop_id` so only crops registered on the selected field are offered via `formCrops`.
  - `backend/app/routers/agriculture.py` scopes crop/production reads and writes to the farmer's `farm_id`, checks crop ownership before harvest entry, and rejects recommendations against another farm's field.
  - `backend/app/routers/core.py` scopes `/api/fields/{field_id}/profile` to the farmer's `farm_id`.
  - `backend/tests/test_platform.py::test_farmer_records_scoped_to_assigned_farm` covers the cross-farm denial paths.

- [x] **Actionable assistant entry**
  - `Fields.tsx` renders a secondary “Need a new field?” button that dispatches `progeny:ask-advisor` with `How do I register a new field?`.
  - `Shell.tsx` listens for that event, opens the floating drawer, and clears the pending question after it is handled.
  - `AdvisoryDrawer.tsx` accepts `pendingQuestion` / `onQuestionHandled`, switches to the Ask tab, and submits the question deterministically. Focus restoration remains owned by the drawer.

- [x] **Visible recommendation failures**
  - `Recommendations.tsx` surfaces weather load failures once as a toast and persistently as an `ErrorBox` with retry.
  - Evaluation failures set `rankingError`, display it in the ranking panel, and toast it; input changes clear the stale ranking and error. The form uses `aria-busy` and a disabled `fieldset` while `busy`.
  - Null scores render “Not scored — insufficient data”; no score is shown when data is absent.

- [x] **Latest soil snapshot**
  - `Fields.tsx` reads the last row of `data.soil` via `soilRows[soilRows.length - 1]` because `/api/fields/{field_id}/profile` returns soil records ordered oldest-first.
  - The same card shows stored irrigation zone rule state and the latest field alert, with retryable errors for each resource.

- [x] **Uncommitted state**
  - All frontend, backend and plan edits remain in the working tree for final review; no commit has been created.
