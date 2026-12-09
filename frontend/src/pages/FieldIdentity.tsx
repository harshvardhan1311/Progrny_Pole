import { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react'
import { FieldMap } from '../components/FieldMap'
import { TrendChart } from '../components/charts'
import { Badge, Card, KpiCard, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function FieldIdentity() {
  const { fields, selectedField, status } = useApp()
  const [fieldId, setFieldId] = useState(() => String(selectedField || fields[0]?.id || ''))
  useEffect(() => {
    if (!fieldId && fields.length > 0) setFieldId(String(fields[0].id))
  }, [fieldId, fields])
  const profile = useResource<any>(fieldId ? `/api/fields/${fieldId}/profile` : null, [fieldId], 15000)

  return (
    <div>
      <PageHeader title="Digital Field Identity"
        visual="/images/saffron-rajmash-intercrop.webp"
        subtitle="A persistent 360-degree profile for every plot: soil history, crops, irrigation, production, protection events and natural inputs."
        actions={<><SourceTag source={status?.source} /><select aria-label="Select field profile" className="input w-60" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
          {fields.map((field) => <option key={field.id} value={field.id}>{field.name} · {field.code}</option>)}
        </select></>} />

      <ResourceView state={profile}>{(data) => <>
        <div className="grid-kpi">
          <KpiCard title="Field code" value={data.field.code} note={data.field.name} icon={<MapPin className="h-4 w-4" />} />
          <KpiCard title="Area" value={fmt.number(data.field.area_ha, 2)} unit="ha" note={data.field.soil_type || 'Soil type not entered'} />
          <KpiCard title="Water consumed" value={fmt.number(data.totals.litres)} unit="L" note={`${data.irrigation.length} irrigation records`} />
          <KpiCard title="Electricity consumed" value={fmt.number(data.totals.kwh, 2)} unit="kWh" note="From logged irrigation cycles" />
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1.4fr]">
          <Card>
            <h2 className="section-title mb-3">Persistent profile</h2>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                ['Field ID', data.field.code], ['Owner reference', `Farm ${data.field.farm_id}`],
                ['Location', data.field.latitude ? `${data.field.latitude}, ${data.field.longitude}` : 'Not entered'],
                ['Soil type', data.field.soil_type || 'Not entered'],
                ['Registered nodes', String(data.nodes.length)], ['Stored crops', String(data.crops.length)],
                ['Disease/protection alerts', String(data.alerts.length)], ['Photographs', String(data.images.length)],
              ].map(([label, value]) => <div key={label} className="rounded-2xl bg-canvas p-3"><dt className="label">{label}</dt><dd className="font-medium">{value}</dd></div>)}
            </dl>
            <p className="mt-3 text-xs text-on-tertiary-container">{data.ph_label}</p>
            <p className="mt-2 text-xs text-muted">No nutrient concentration is inferred from pH or moisture.</p>
          </Card>
          <Card><h2 className="section-title mb-3">Field location &amp; nodes</h2>
            <FieldMap fields={[data.field]} nodes={data.nodes} height={320} />
            <ul className="mt-3 space-y-2">{data.nodes.map((node: any) => <li key={node.id} className="flex items-center justify-between text-sm">
              <span className="mono">{node.device_id}</span><Badge value={node.computed_status ?? node.status} />
            </li>)}{data.nodes.length === 0 && <li className="text-sm text-muted">No nodes assigned.</li>}</ul>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-2">Soil moisture history</h2>
            <TrendChart points={data.soil.map((row: any) => ({ ts: row.ts, value: row.moisture }))} title="Moisture" unit="%" type="area" /></Card>
          <Card><h2 className="section-title mb-2">Indicative pH history</h2>
            <TrendChart points={data.soil.map((row: any) => ({ ts: row.ts, value: row.ph }))} title="Indicative pH" color="var(--color-leaf)" /></Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-3">Crop cultivation history</h2>
            <SimpleTable columns={[
              { key: 'name', label: 'Crop' }, { key: 'variety', label: 'Variety' },
              { key: 'stage', label: 'Stage' }, { key: 'method', label: 'Method' },
              { key: 'sowing_date', label: 'Sown', render: (r) => fmt.date(r.sowing_date) },
              { key: 'inputs', label: 'Natural inputs', render: (r) => JSON.stringify(r.inputs ?? {}) },
            ]} rows={data.crops} empty="No crops registered for this field." /></Card>
          <Card><h2 className="section-title mb-3">Seasonal production</h2>
            {Object.entries((data.production as any[]).reduce<Record<string, number>>((acc, row: any) => {
              const year = String(row.harvest_date).slice(0, 4)
              acc[year] = (acc[year] ?? 0) + Number(row.quantity_kg ?? 0)
              return acc
            }, {})).map(([year, kg]) => <div key={year} className="mb-2 flex items-center justify-between rounded-2xl bg-canvas p-3 text-sm"><span>{year}</span><strong>{fmt.number(kg, 1)} kg</strong></div>)}
            {data.production.length === 0 && <p className="text-sm text-muted">No production records.</p>}
            <p className="mt-3 text-xs text-muted">Total entered harvest: {fmt.number(data.totals.harvest_kg, 1)} kg. These are database records, not yield predictions.</p>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-3">Irrigation &amp; water identity</h2>
            <SimpleTable columns={[
              { key: 'started_at', label: 'Started', render: (r) => fmt.date(r.started_at) },
              { key: 'mode', label: 'Mode' },
              { key: 'litres', label: 'Litres', render: (r) => fmt.number(r.litres) },
              { key: 'kwh', label: 'kWh', render: (r) => fmt.number(r.kwh, 3) },
              { key: 'source', label: 'Source', render: (r) => <SourceTag source={r.source} /> },
            ]} rows={data.irrigation.slice(0, 30)} empty="No irrigation records." /></Card>
          <Card><h2 className="section-title mb-3">Disease, intrusion &amp; image history</h2>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {data.alerts.map((alert: any) => <div key={alert.id} className="rounded-2xl border border-line p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">{alert.title}</span><Badge value={alert.severity} /></div>
                <p className="mt-1 text-muted">{fmt.date(alert.created_at)} · {alert.category}</p>
              </div>)}
              {data.images.map((image: any) => <div key={image.id} className="rounded-2xl border border-line p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">{image.original_name}</span><Badge value={image.ai_status} /></div>
              </div>)}
              {data.alerts.length === 0 && data.images.length === 0 && <p className="text-sm text-muted">No protection events or images recorded.</p>}
            </div>
          </Card>
        </div>
      </>}</ResourceView>
    </div>
  )
}
