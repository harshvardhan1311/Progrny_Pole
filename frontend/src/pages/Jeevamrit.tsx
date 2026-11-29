import { useState, type FormEvent } from 'react'
import { FlaskConical, Info } from 'lucide-react'
import { BarPanel, TrendChart } from '../components/charts'
import { Badge, Card, EmptyState, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, toNumber } from '../lib/utils'

const today = new Date().toISOString().slice(0, 10)

export function Jeevamrit() {
  const { toast, status } = useApp()
  const batches = useResource<any>('/api/jeevamrit/batches', [], 15000)
  const [selected, setSelected] = useState<number | null>(null)
  const [showBatch, setShowBatch] = useState(false)
  const [showTest, setShowTest] = useState(false)
  const [batchForm, setBatchForm] = useState({ batch_id: '', preparation_date: today, operator: '', fermentation_days: '7', temperature: '', ph: '' })
  const [testForm, setTestForm] = useState({ co2_ppm: '', temperature: '', note: '' })
  const list = batches.data?.items ?? []
  const batchId = selected ?? list[0]?.id ?? null
  const batch = list.find((item: any) => item.id === batchId)
  const tests = useResource<any>(batchId ? `/api/jeevamrit/tests/${batchId}` : null, [batchId])

  const addBatch = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/jeevamrit/batches', {
        ...batchForm,
        fermentation_days: toNumber(batchForm.fermentation_days, 7),
        temperature: batchForm.temperature ? Number(batchForm.temperature) : null,
        ph: batchForm.ph ? Number(batchForm.ph) : null,
        ingredients: { cow_dung_kg: 2, cow_urine_l: 1, jaggery_kg: 0.5, pulse_flour_kg: 0.5, soil: 'local' },
      })
      toast('Batch registered. Readiness remains experimental and unvalidated.', 'success')
      setShowBatch(false); batches.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const addTest = async (event: FormEvent) => {
    event.preventDefault()
    if (!batchId) return
    try {
      const result = await api.post('/api/jeevamrit/test', {
        batch_id: batchId, co2_ppm: toNumber(testForm.co2_ppm),
        temperature: testForm.temperature ? Number(testForm.temperature) : null,
        note: testForm.note, source: 'manual',
      })
      toast(`Test recorded: ${result.decision} (experimental rule)`, 'success')
      setShowTest(false); setTestForm({ co2_ppm: '', temperature: '', note: '' }); tests.reload(); batches.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Jeevamrit Laboratory — Stage 2"
        visual="/images/jeevamrit-fermentation-lab.webp"
        subtitle="Bench CO₂ tester readings for homemade Jeevamrit batches. This device is separate from the irrigation PLC and its readiness rule is not scientifically validated."
        actions={<><span className="badge-warn">EXPERIMENTAL</span><SourceTag source={status?.source} /><button className="btn-primary" onClick={() => setShowBatch(true)}>Register batch</button></>} />

      <div className="mb-4 rounded-2xl border border-tertiary/40 bg-tertiary-container p-4 text-sm text-on-tertiary-container">
        <div className="flex items-start gap-2"><Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <p><strong>Unvalidated decision rule:</strong> a batch is marked READY only when CO₂ ≥ {fmt.number(batch?.decision_rule?.co2_ready_ppm ?? 1200, 0)} ppm and fermentation ≥ {fmt.number(batch?.decision_rule?.minimum_days ?? 5, 0)} days. This has not been validated against laboratory microbial counts. Treat the result as an experimental indicator only.</p>
        </div>
      </div>

      <ResourceView state={batches}>{(data) => <>
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="h-fit">
            <div className="mb-3 flex items-center justify-between"><h2 className="section-title">Batches</h2><span className="text-xs text-muted">{data.items.length}</span></div>
            <div className="space-y-2">
              {data.items.map((item: any) => <button key={item.id} onClick={() => setSelected(item.id)}
                className={`w-full rounded-2xl border p-3 text-left ${batchId === item.id ? 'border-forest bg-forest/5' : 'border-line hover:bg-canvas'}`}>
                <div className="flex items-center justify-between gap-2"><span className="mono font-semibold">{item.batch_id}</span><Badge value={item.status} /></div>
                <p className="mt-1 text-xs text-muted">Prepared {fmt.date(item.preparation_date)} · {item.fermentation_days} days · {item.operator || 'operator not entered'}</p>
              </button>)}
              {data.items.length === 0 && <p className="text-sm text-muted">No batches registered.</p>}
            </div>
          </Card>

          <div className="space-y-4">
            {batch ? <>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h2 className="text-lg font-semibold mono">{batch.batch_id}</h2><p className="text-sm text-muted">Prepared {fmt.date(batch.preparation_date)} · operator {batch.operator || '—'}</p></div>
                  <div className="flex flex-wrap items-center gap-2"><Badge value={batch.status} /><SourceTag source={batch.source ?? status?.source} /><button className="btn-primary py-1.5" onClick={() => setShowTest(true)}>Record CO₂ test</button></div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[['Fermentation days', fmt.number(batch.fermentation_days, 0), ''], ['Temperature', fmt.number(batch.temperature), '°C'], ['pH', fmt.number(batch.ph, 2), ''], ['Lab validated', batch.validated_against_lab ? 'YES' : 'NO', '']].map(([label, value, unit]) =>
                    <div key={label} className="rounded-2xl bg-canvas p-3"><p className="label">{label}</p><p className="text-xl font-semibold">{value}<span className="ml-1 text-xs text-muted">{unit}</span></p></div>)}
                </div>
                <p className="mt-3 text-xs text-muted">Ingredients: {Object.entries(batch.ingredients ?? {}).map(([key, value]) => `${key}: ${value}`).join(', ') || 'Not entered'}</p>
              </Card>

              <Card>
                <h2 className="section-title mb-2">CO₂ trend</h2>
                <ResourceView state={tests}>{(result) => <>
                  <TrendChart points={result.items.map((item: any) => ({ ts: item.ts, value: item.co2_ppm }))} title="CO₂" unit="ppm" color="var(--color-tertiary)" />
                  <p className="mt-2 text-xs text-muted">Manual bench readings only. Connected tester status: AWAITING_CONFIGURATION.</p>
                </>}</ResourceView>
              </Card>
            </> : <EmptyState title="Select a batch" message="Register a batch to record CO₂ readings." />}
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-2">Configured readiness threshold by batch</h2>
            <BarPanel data={data.items.map((item: any) => ({ batch: item.batch_id, ppm: item.decision_rule?.co2_ready_ppm ?? 1200 }))} xKey="batch" yKey="ppm" unit="ppm" color="var(--color-leaf)" />
            <p className="mt-1 text-xs text-muted">Bars show the configured experimental threshold, not measured values from every batch.</p>
          </Card>
          <Card><h2 className="section-title mb-2">Test history &amp; operator comparison</h2>
            <ResourceView state={tests}>{(result) => <SimpleTable columns={[
              { key: 'ts', label: 'Time', render: (r) => fmt.date(r.ts) },
              { key: 'co2_ppm', label: 'CO₂ ppm', render: (r) => fmt.number(r.co2_ppm, 0) },
              { key: 'temperature', label: 'Temp', render: (r) => fmt.number(r.temperature) },
              { key: 'decision', label: 'Rule result', render: (r) => <Badge value={r.decision} /> },
              { key: 'source', label: 'Source', render: (r) => <SourceTag source={r.source} /> },
              { key: 'note', label: 'Note' },
            ]} rows={result.items} empty="No CO₂ tests recorded for this batch." />}</ResourceView>
          </Card>
        </div>
      </>}</ResourceView>

      <Modal open={showBatch} title="Register Jeevamrit batch" onClose={() => setShowBatch(false)}>
        <form className="space-y-3" onSubmit={addBatch}>
          <Field label="Batch ID"><input className="input" required value={batchForm.batch_id} onChange={(e) => setBatchForm({ ...batchForm, batch_id: e.target.value.toUpperCase() })} placeholder="JEV-2026-01" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Preparation date"><input className="input" type="date" required value={batchForm.preparation_date} onChange={(e) => setBatchForm({ ...batchForm, preparation_date: e.target.value })} /></Field>
            <Field label="Operator"><input className="input" value={batchForm.operator} onChange={(e) => setBatchForm({ ...batchForm, operator: e.target.value })} /></Field></div>
          <div className="grid grid-cols-3 gap-3"><Field label="Days"><input className="input" type="number" min="0" value={batchForm.fermentation_days} onChange={(e) => setBatchForm({ ...batchForm, fermentation_days: e.target.value })} /></Field>
            <Field label="Temp °C"><input className="input" type="number" step="any" value={batchForm.temperature} onChange={(e) => setBatchForm({ ...batchForm, temperature: e.target.value })} /></Field>
            <Field label="pH"><input className="input" type="number" step="any" value={batchForm.ph} onChange={(e) => setBatchForm({ ...batchForm, ph: e.target.value })} /></Field></div>
          <p className="text-xs text-muted">Standard ingredient quantities are stored as an editable record. The readiness rule comes from backend settings.</p>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setShowBatch(false)}>Cancel</button><button className="btn-primary" type="submit"><FlaskConical className="h-4 w-4" /> Register batch</button></div>
        </form>
      </Modal>

      <Modal open={showTest} title="Record bench CO₂ test" onClose={() => setShowTest(false)}>
        <form className="space-y-3" onSubmit={addTest}>
          <Field label="CO₂ (ppm)"><input className="input" type="number" min="0" required value={testForm.co2_ppm} onChange={(e) => setTestForm({ ...testForm, co2_ppm: e.target.value })} /></Field>
          <Field label="Temperature °C"><input className="input" type="number" step="any" value={testForm.temperature} onChange={(e) => setTestForm({ ...testForm, temperature: e.target.value })} /></Field>
          <Field label="Note"><textarea className="input min-h-20" value={testForm.note} onChange={(e) => setTestForm({ ...testForm, note: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setShowTest(false)}>Cancel</button><button className="btn-primary" type="submit">Save test</button></div>
        </form>
      </Modal>
    </div>
  )
}
