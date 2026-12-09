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
