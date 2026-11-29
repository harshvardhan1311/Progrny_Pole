import { useMemo, useState } from 'react'
import { Download, FileText, Target } from 'lucide-react'
import { BarPanel, TrendChart } from '../components/charts'
import { Badge, Card, EmptyState, Field, KpiCard, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Analytics() {
  const { toast, status, fields } = useApp()
  const [days, setDays] = useState('30')
  const [fieldId, setFieldId] = useState('')
  const summary = useResource<any>('/api/analytics/summary', [], 15000)
  const moisture = useResource<any>(`/api/analytics/series?metric=moisture&hours=${Number(days) * 24}`, [days], 15000)
  const ph = useResource<any>(`/api/analytics/series?metric=ph&hours=${Number(days) * 24}`, [days], 15000)
  const temperature = useResource<any>(`/api/analytics/series?metric=temperature&hours=${Number(days) * 24}`, [days], 15000)
  const irrigation = useResource<any>(`/api/irrigation/history?days=${days}`, [days], 15000)
  const alerts = useResource<any>(`/api/alerts?limit=500`, [], 15000)
  const comparison = useResource<any>('/api/analytics/irrigation/comparison', [], 15000)

  const scoped = (series: any) => (series?.points ?? []).filter((point: any) => !fieldId || String(point.label).replace('Field ', '') === fieldId)
  const events = useMemo<any[]>(() => ((irrigation.data?.items ?? []) as any[]).filter((row: any) => !fieldId || String(row.field_id) === fieldId), [irrigation.data, fieldId])
  const dailyWater = useMemo(() => Object.entries(events.reduce<Record<string, number>>((acc, row: any) => {
    const date = String(row.started_at).slice(0, 10)
    acc[date] = (acc[date] ?? 0) + Number(row.litres ?? 0)
    return acc
  }, {})).map(([date, litres]) => ({ date, litres: Math.round(litres * 10) / 10 })), [events])
  const dailyEnergy = useMemo(() => Object.entries(events.reduce<Record<string, number>>((acc, row: any) => {
    const date = String(row.started_at).slice(0, 10)
    acc[date] = (acc[date] ?? 0) + Number(row.kwh ?? 0)
    return acc
  }, {})).map(([date, kwh]) => ({ date, kwh: Math.round(kwh * 1000) / 1000 })), [events])
  const zoneWater = useMemo(() => Object.entries(events.reduce<Record<string, number>>((acc, row: any) => {
    const zone = `Zone ${row.zone_id}`
    acc[zone] = (acc[zone] ?? 0) + Number(row.litres ?? 0)
    return acc
  }, {})).map(([zone, litres]) => ({ zone, litres: Math.round(litres) })), [events])

  const download = async (path: string, filename: string) => {
    try { await api.download(path, filename); toast(`${filename} downloaded.`, 'success') }
    catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Analytics & Reports"
        subtitle="Aggregations come from stored telemetry and irrigation records. The 20% water saving is a project target until a measured timer baseline exists."
        actions={<SourceTag source={status?.source} />} />

      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Period"><select className="input" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option>
          </select></Field>
          <Field label="Field"><select className="input" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
            <option value="">All fields</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
          </select></Field>
          <div className="flex flex-wrap items-end gap-2">
            <button className="btn-outline" onClick={() => download(`/api/analytics/export.csv?type=water&days=${days}`, `progeny-water-${days}d.csv`)}><Download className="h-4 w-4" /> Water CSV</button>
            <button className="btn-outline" onClick={() => download(`/api/analytics/export.csv?type=energy&days=${days}`, `progeny-energy-${days}d.csv`)}><Download className="h-4 w-4" /> Energy CSV</button>
            <button className="btn-outline" onClick={() => download(`/api/analytics/export.csv?type=soil&days=${days}`, `progeny-soil-${days}d.csv`)}><Download className="h-4 w-4" /> Soil CSV</button>
            <button className="btn-outline" onClick={() => download(`/api/analytics/export.csv?type=alerts&days=${days}`, `progeny-alerts-${days}d.csv`)}><Download className="h-4 w-4" /> Alerts CSV</button>
            <button className="btn-primary" onClick={() => download(`/api/analytics/report.pdf?days=${days}`, `progeny-report-${days}d.pdf`)}><FileText className="h-4 w-4" /> PDF report</button>
          </div>
        </div>
      </Card>

      <ResourceView state={summary}>{(data) => <>
        <div className="grid-kpi">
          <KpiCard title="Water this period" value={fmt.number(dailyWater.reduce((sum, row) => sum + row.litres, 0))} unit="L" note={`${events.length} recorded cycles`} />
          <KpiCard title="Electricity this period" value={fmt.number(dailyEnergy.reduce((sum, row) => sum + row.kwh, 0), 2)} unit="kWh" />
          <KpiCard title="Energy intensity" value={fmt.number(data.energy.kwh_per_m3, 2)} unit="kWh/m³" note="Measured litres and kWh" />
          <KpiCard title="Pump operating hours" value={fmt.number(data.energy.pump_hours, 1)} unit="h" />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
          <Card className="border-tertiary/40 bg-amber/5">
            <div className="flex items-start gap-3"><Target className="mt-0.5 h-5 w-5 shrink-0 text-amber" aria-hidden />
              <div><p className="label">Water saving target</p><p className="text-2xl font-semibold">≥ {comparison.data?.project_target?.saving_pct ?? 20}%</p>
                <p className="mt-1 text-sm text-on-tertiary-container">{comparison.data?.project_target?.status ?? 'PROJECT_TARGET'} — measured litres versus a timer at the same soil-moisture band, with plants equally healthy.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2"><Badge value={comparison.data?.status ?? 'NO_VALID_BASELINE'} />
                  <span className="text-xs text-muted">Measured saving: {comparison.data?.measured_saving_pct !== null && comparison.data?.measured_saving_pct !== undefined ? `${comparison.data.measured_saving_pct}%` : 'not available'}</span></div>
                <p className="mt-2 text-xs text-muted">{comparison.data?.note ?? 'No saving is claimed until a timer bed is measured.'}</p>
              </div>
            </div>
          </Card>
          <Card><h2 className="section-title mb-2">Data provenance</h2>
            <ul className="space-y-2 text-sm"><li className="flex justify-between"><span>Source</span><SourceTag source={data.source} /></li>
              <li className="flex justify-between"><span>Database</span><span className="mono">{data.source === 'demo' ? 'Local database' : 'Configured database'}</span></li>
              <li className="flex justify-between"><span>Telemetry schema</span><span className="mono">1.0</span></li></ul>
          </Card>
        </div>
      </>}</ResourceView>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card><h2 className="section-title mb-2">Daily water consumption (L)</h2><BarPanel data={dailyWater} xKey="date" yKey="litres" unit="L" /></Card>
        <Card><h2 className="section-title mb-2">Daily electricity consumption (kWh)</h2><BarPanel data={dailyEnergy} xKey="date" yKey="kwh" unit="kWh" color="var(--color-tertiary)" /></Card>
        <Card><div className="mb-2 flex items-center justify-between"><h2 className="section-title">Soil moisture trend</h2><SourceTag source={moisture.data?.source} /></div>
          <ResourceView state={moisture}>{() => <TrendChart points={scoped(moisture.data)} title="Moisture" unit="%" type="area" />}</ResourceView></Card>
        <Card><h2 className="section-title mb-2">Indicative pH trend</h2>
          <ResourceView state={ph}>{() => <TrendChart points={scoped(ph.data)} title="Indicative pH" color="var(--color-leaf)" />}</ResourceView></Card>
        <Card><h2 className="section-title mb-2">Temperature trend</h2>
          <ResourceView state={temperature}>{() => <TrendChart points={scoped(temperature.data)} title="Temperature" unit="°C" color="var(--color-error)" />}</ResourceView></Card>
        <Card><h2 className="section-title mb-2">Zone-wise water usage</h2><BarPanel data={zoneWater} xKey="zone" yKey="litres" unit="L" color="var(--color-primary)" /></Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <ResourceView state={irrigation}>{(result) => <Card><h2 className="section-title mb-3">Irrigation records</h2>
          <SimpleTable columns={[
            { key: 'started_at', label: 'Started', render: (r) => fmt.date(r.started_at) },
            { key: 'zone_id', label: 'Zone', render: (r) => `Zone ${r.zone_id}` },
            { key: 'litres', label: 'L', render: (r) => fmt.number(r.litres) },
            { key: 'kwh', label: 'kWh', render: (r) => fmt.number(r.kwh, 3) },
          ]} rows={events} empty="No irrigation records in this period." /></Card>}</ResourceView>
        <ResourceView state={alerts}>{(result) => <Card><h2 className="section-title mb-3">Risk &amp; event history</h2>
          <SimpleTable columns={[
            { key: 'created_at', label: 'Time', render: (r) => fmt.date(r.created_at) },
            { key: 'category', label: 'Category' },
            { key: 'severity', label: 'Severity', render: (r) => <Badge value={r.severity} /> },
            { key: 'title', label: 'Event' },
          ]} rows={result.items.filter((item: any) => !fieldId || String(item.field_id) === fieldId).slice(0, 40)} empty="No events recorded." /></Card>}</ResourceView>
      </div>

      {dailyWater.length === 0 && <div className="mt-4"><EmptyState title="No measured water data in this period" message="Extend the period or connect a flow meter. The project target is not calculated from missing measurements." /></div>}
    </div>
  )
}
