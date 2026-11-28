import { useState, type FormEvent } from 'react'
import { FieldMap } from '../components/FieldMap'
import { TrendChart } from '../components/charts'
import { Badge, Card, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, timeAgo, toNumber } from '../lib/utils'
import { interpretSensorReading } from '../lib/advice'

export function FieldMonitoring() {
  const { toast, fields, refresh, status } = useApp()
  const { can } = useAuth()
  const devices = useResource<any>('/api/devices?kind=node', [], 15000)
  const zones = useResource<any>('/api/irrigation/zones')
  const [selected, setSelected] = useState('NODE-001')
  const [register, setRegister] = useState(false)
  const [form, setForm] = useState({ device_id: '', label: '', field_id: '', capabilities: ['moisture', 'temperature'] })
  const [calibration, setCalibration] = useState({ sensor: 'soil_moisture', reference_value: '', measured_value: '', note: '' })

  const nodes = devices.data?.items ?? []
  const node = nodes.find((item: any) => item.device_id === selected) ?? nodes[0]
  const history = useResource<any>(node ? `/api/telemetry/history?device_id=${node.device_id}&hours=168` : null, [node?.device_id], 15000)
  const calibrationRecords = useResource<any>(node ? `/api/calibration/${node.device_id}` : null, [node?.device_id])

  const submitRegistration = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/devices', { ...form, kind: 'node', field_id: Number(form.field_id) || null, zone_id: null, config: {} })
      toast('Node registered. Status is awaiting configuration until it reports.', 'success')
      setRegister(false); devices.reload(); refresh()
      setForm({ device_id: '', label: '', field_id: '', capabilities: ['moisture', 'temperature'] })
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const submitCalibration = async (event: FormEvent) => {
    event.preventDefault()
    if (!node) return
    try {
      await api.post('/api/calibration', {
        device_id: node.device_id, sensor: calibration.sensor,
        reference_value: toNumber(calibration.reference_value), measured_value: toNumber(calibration.measured_value),
        note: calibration.note, verified_by: '',
      })
      toast('Calibration record saved.', 'success'); calibrationRecords.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const assignNode = async (fieldId: string) => {
    if (!node) return
    try {
      await api.patch(`/api/devices/${node.device_id}`, { field_id: Number(fieldId) || null })
      toast('Node assignment updated.', 'success'); devices.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Live Field Monitoring" subtitle="Individual smart agro poles, their sensors, radio health and calibration history."
        actions={<>{can('administrator') && <button className="btn-primary" onClick={() => setRegister(true)}>Register node</button>}</>} />

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Card className="h-fit">
          <h2 className="section-title mb-3">Field nodes</h2>
          <ResourceView state={devices}>{(result) => <ul className="space-y-2">
            {result.items.map((item: any) => <li key={item.id}>
              <button onClick={() => setSelected(item.device_id)}
                className={`w-full rounded-2xl border p-3 text-left transition-colors ${selected === item.device_id ? 'border-forest bg-forest/5' : 'border-line hover:bg-canvas'}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-semibold mono">{item.device_id}</span><Badge value={item.computed_status} /></div>
                <p className="mt-1 text-xs text-muted">{item.label} · {timeAgo(item.last_seen)}</p>
                <p className="mt-1 text-xs">Battery {fmt.number(item.battery_voltage, 2)} V · RSSI {fmt.number(item.rssi, 0)} dBm</p>
              </button>
            </li>)}
            {result.items.length === 0 && <li className="text-sm text-muted">No nodes registered.</li>}
          </ul>}</ResourceView>
        </Card>

        <div className="space-y-4">
          {node && <>
            <Card>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-semibold mono">{node.device_id}</h2><p className="text-sm text-muted">{node.label}</p></div>
                <div className="flex flex-wrap items-center gap-2"><Badge value={node.computed_status} /><SourceTag source={node.source ?? status?.source} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['Soil moisture', fmt.number(history.data?.items?.at(-1)?.soil_moisture), '%'],
                  ['Indicative pH', fmt.number(history.data?.items?.at(-1)?.soil_ph, 2), ''],
                  ['Temperature', fmt.number(history.data?.items?.at(-1)?.temperature), '°C'],
                  ['Humidity', fmt.number(history.data?.items?.at(-1)?.humidity), '%'],
                  ['Light', fmt.number(history.data?.items?.at(-1)?.light_intensity, 0), 'lux'],
                  ['Battery', fmt.number(node.battery_voltage, 2), 'V'],
                  ['LoRa RSSI', fmt.number(node.rssi, 0), 'dBm'],
                  ['Last packet', timeAgo(node.last_seen), ''],
                ].map(([label, value, unit]) => <div key={label} className="rounded-2xl bg-canvas p-3">
                  <p className="text-[11px] font-semibold uppercase text-muted">{label}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{value}<span className="ml-1 text-xs text-muted">{unit}</span></p>
                </div>)}
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {Object.entries(node.capabilities ?? {}).filter(([, enabled]) => enabled).map(([capability]) => <span key={capability} className="badge-neutral">{capability}</span>)}
              </div>
              {can('technical_operator') && <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <label className="min-w-48"><span className="label">Assign to field</span>
                  <select className="input" value={node.field_id ?? ''} onChange={(e) => assignNode(e.target.value)}>
                    <option value="">Unassigned</option>
                    {fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
                  </select>
                </label>
                <p className="text-xs text-muted">Associate valve zones from the irrigation module.</p>
              </div>}
            </Card>

            <Card>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-title">Sensor reading → meaning → action</h2>
                <Badge value="RULE BANDS" label="Rule bands" />
              </div>
              <p className="text-xs text-muted">Each row shows what the reading means under the configured bands. No nutrient dose, diagnosis or yield claim is inferred.</p>
              <div className="mt-3">
                {interpretSensorReading(history.data?.items?.at(-1), node).map((row) => <div key={row.label} className="reading-row">
                  <span className="reading-label">{row.label}</span>
                  <span className={`reading-value ${row.tone === 'bad' ? 'text-error-strong' : row.tone === 'watch' ? 'text-on-tertiary-container' : ''}`}>{row.value}</span>
                  <span className="reading-action">{row.meaning}</span>
                </div>)}
                {interpretSensorReading(history.data?.items?.at(-1), node).length === 0 && <p className="py-4 text-sm text-muted">No sensor readings are available for this node.</p>}
              </div>
            </Card>

            <Card>
              <h2 className="section-title mb-2">Historical readings</h2>
              <ResourceView state={history}>{(result) => <>
                <TrendChart points={result.items.map((item: any) => ({ ts: item.ts, value: item.soil_moisture }))} title="Moisture" unit="%" />
                <p className="mt-2 text-xs text-muted">{result.count} packets in the selected window. Missing optional sensors are stored as null, not invented.</p>
              </>}</ResourceView>
            </Card>

            <Card>
              <h2 className="section-title mb-3">Sensor calibration records</h2>
              {can('technical_operator') && <form className="mb-4 grid gap-3 sm:grid-cols-4" onSubmit={submitCalibration}>
                <Field label="Sensor"><select className="input" value={calibration.sensor} onChange={(e) => setCalibration({ ...calibration, sensor: e.target.value })}>
                  <option value="soil_moisture">Soil moisture</option><option value="soil_ph">Indicative pH</option><option value="temperature">Temperature</option>
                </select></Field>
                <Field label="Reference"><input className="input" type="number" step="any" required value={calibration.reference_value} onChange={(e) => setCalibration({ ...calibration, reference_value: e.target.value })} /></Field>
                <Field label="Measured"><input className="input" type="number" step="any" required value={calibration.measured_value} onChange={(e) => setCalibration({ ...calibration, measured_value: e.target.value })} /></Field>
                <button className="btn-primary mt-6" type="submit">Add record</button>
              </form>}
              <ResourceView state={calibrationRecords}>{(result) => <SimpleTable
                columns={[
                  { key: 'sensor', label: 'Sensor' },
                  { key: 'reference_value', label: 'Reference', render: (r) => fmt.number(r.reference_value, 2) },
                  { key: 'measured_value', label: 'Measured', render: (r) => fmt.number(r.measured_value, 2) },
                  { key: 'created_at', label: 'Date', render: (r) => fmt.date(r.created_at) },
                ]} rows={result.items} empty="No calibration records for this node." />}</ResourceView>
            </Card>
          </>}
        </div>
      </div>

      <Card className="mt-4">
        <h2 className="section-title mb-3">Field layout &amp; node positions</h2>
        <FieldMap fields={fields} nodes={nodes} />
        <p className="mt-2 text-xs text-muted">Positions are field registration data. Marker status comes from node telemetry and packet age.</p>
      </Card>

      <Modal open={register} title="Register a field node" onClose={() => setRegister(false)}>
        <form className="space-y-3" onSubmit={submitRegistration}>
          <Field label="Device ID"><input className="input" required value={form.device_id} onChange={(e) => setForm({ ...form, device_id: e.target.value.toUpperCase() })} placeholder="NODE-004" /></Field>
          <Field label="Label"><input className="input" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Orchard north pole" /></Field>
          <Field label="Field"><select className="input" value={form.field_id} onChange={(e) => setForm({ ...form, field_id: e.target.value })}>
            <option value="">Unassigned</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
          </select></Field>
          <Field label="Capabilities" hint="Comma-separated: moisture, ph, temperature, camera, pir"><input className="input" value={form.capabilities.join(', ')} onChange={(e) => setForm({ ...form, capabilities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-outline" onClick={() => setRegister(false)}>Cancel</button><button className="btn-primary" type="submit">Register node</button></div>
        </form>
      </Modal>
    </div>
  )
}
