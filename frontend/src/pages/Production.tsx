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
