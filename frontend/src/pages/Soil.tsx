import { useState } from 'react'
import { FlaskConical, Info } from 'lucide-react'
import { TrendChart } from '../components/charts'
import { Badge, Card, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Soil() {
  const { fields, selectedField, status } = useApp()
  const [fieldId, setFieldId] = useState(selectedField || '1')
  const moisture = useResource<any>('/api/analytics/series?metric=moisture&hours=720', [], 15000)
  const ph = useResource<any>('/api/analytics/series?metric=ph&hours=720', [], 15000)
  const temperature = useResource<any>('/api/analytics/series?metric=temperature&hours=720', [], 15000)
  const humidity = useResource<any>('/api/analytics/series?metric=humidity&hours=720', [], 15000)
  const nodes = useResource<any>('/api/devices?kind=node')
  const node = (nodes.data?.items ?? []).find((item: any) => String(item.field_id) === String(fieldId))
  const calibration = useResource<any>(node ? `/api/calibration/${node.device_id}` : null, [node?.device_id])

  const field = fields.find((item) => String(item.id) === String(fieldId))
  const scoped = (series: any) => (series?.points ?? []).filter((point: any) => String(point.label).replace('Field ', '') === String(fieldId))
  const latest = (series: any) => scoped(series).at(-1)?.value

  return (
    <div>
      <PageHeader title="Soil Intelligence"
        visual="/images/wheat-plants-closeup.webp"
        subtitle="Soil moisture and indicative pH history with verification records. pH and moisture alone cannot determine nutrient concentrations."
        actions={<><SourceTag source={status?.source} />
          <select aria-label="Select field" className="input w-52" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
            {fields.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></>} />

      <div className="grid-kpi">
        <Card><p className="label">Soil moisture</p><p className="text-2xl font-semibold">{fmt.number(latest(moisture.data))}<span className="ml-1 text-sm text-muted">%</span></p><p className="text-xs text-muted">Latest field reading</p></Card>
        <Card><p className="label">Indicative pH</p><p className="text-2xl font-semibold">{fmt.number(latest(ph.data), 2)}</p><p className="text-xs text-muted">Confirm with handheld meter</p></Card>
        <Card><p className="label">Temperature</p><p className="text-2xl font-semibold">{fmt.number(latest(temperature.data))}<span className="ml-1 text-sm text-muted">°C</span></p></Card>
        <Card><p className="label">Humidity</p><p className="text-2xl font-semibold">{fmt.number(latest(humidity.data))}<span className="ml-1 text-sm text-muted">%</span></p></Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card><div className="mb-2 flex items-center justify-between"><h2 className="section-title">Soil moisture trend</h2><SourceTag source={moisture.data?.source} /></div>
          <ResourceView state={moisture}>{() => <TrendChart points={scoped(moisture.data)} title="Moisture" unit="%" color="var(--color-primary)" type="area" />}</ResourceView></Card>
        <Card><div className="mb-2 flex items-center justify-between"><h2 className="section-title">Indicative pH trend</h2><SourceTag source={ph.data?.source} /></div>
          <ResourceView state={ph}>{() => <TrendChart points={scoped(ph.data)} title="Indicative pH" color="var(--color-leaf)" />}</ResourceView></Card>
        <Card><h2 className="section-title mb-2">Temperature history</h2>
          <ResourceView state={temperature}>{() => <TrendChart points={scoped(temperature.data)} title="Temperature" unit="°C" color="var(--color-error)" />}</ResourceView></Card>
        <Card><h2 className="section-title mb-2">Humidity history</h2>
          <ResourceView state={humidity}>{() => <TrendChart points={scoped(humidity.data)} title="Humidity" unit="%" color="var(--color-tertiary)" />}</ResourceView></Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="section-title mb-2">Field soil profile</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['Field ID', field?.code ?? '—'], ['Area', `${fmt.number(field?.area_ha, 2)} ha`],
              ['Soil type', field?.soil_type ?? 'Not entered'], ['Coordinates', field?.latitude ? `${field.latitude}, ${field.longitude}` : 'Not entered'],
              ['Owner reference', field?.farm_id ? `Farm ${field.farm_id}` : '—'], ['Notes', field?.notes ?? '—'],
            ].map(([label, value]) => <div key={label} className="rounded-2xl bg-canvas p-3"><dt className="label">{label}</dt><dd className="font-medium">{value}</dd></div>)}
          </dl>
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-xs text-on-tertiary-container">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            pH readings are indicative. No nutrient concentration is inferred from pH or moisture. Seasonal comparisons use stored records only.
          </div>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between"><h2 className="section-title">Calibration &amp; verification</h2><Badge value={node ? node.computed_status ?? node.status : 'AWAITING_CONFIGURATION'} /></div>
          <p className="mb-3 text-xs text-muted">{node ? `Node ${node.device_id}` : 'No node assigned to this field'}</p>
          <ResourceView state={calibration}>{(result) => <SimpleTable columns={[
            { key: 'sensor', label: 'Sensor' },
            { key: 'reference_value', label: 'Reference', render: (r) => fmt.number(r.reference_value, 2) },
            { key: 'measured_value', label: 'Measured', render: (r) => fmt.number(r.measured_value, 2) },
            { key: 'verified_by', label: 'Verified by' },
            { key: 'created_at', label: 'Date', render: (r) => fmt.date(r.created_at) },
          ]} rows={result.items} empty="No calibration or handheld verification records for this field." />}</ResourceView>
          <p className="mt-3 flex items-center gap-1 text-xs text-muted"><FlaskConical className="h-3.5 w-3.5" /> Add verification records from Live Field Monitoring.</p>
        </Card>
      </div>
    </div>
  )
}
