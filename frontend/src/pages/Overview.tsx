import { AlertTriangle, ArrowUpRight, Droplets, Gauge, Leaf, Radio, Thermometer } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { TrendChart } from '../components/charts'
import { Card, PageHeader, PrioritySection, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { buildAdvisories } from '../lib/advice'
import { modeForRole } from '../lib/role'
import { useResource } from '../lib/useResource'
import { fmt, timeAgo } from '../lib/utils'

export function Overview() {
  const navigate = useNavigate()
  const { status, refresh } = useApp()
  const { user } = useAuth()
  const mode = modeForRole(user?.role)
  const summary = useResource<any>('/api/analytics/summary', [], 15000)
  const moisture = useResource<any>('/api/analytics/series?metric=moisture&hours=168', [], 15000)
  const irrigation = useResource<any>('/api/irrigation/history?days=7', [], 15000)
  const alerts = useResource<any>('/api/alerts?limit=8', [], 15000)
  const recommendations = useResource<any>('/api/irrigation/recommendations', [], 15000)
  const cropHealth = useResource<any>('/api/crop-health', [], 30000)
  const weather = useResource<any>('/api/weather?hours=24', [], 30000)

  const advisoryIncomplete = Boolean(
    recommendations.error || cropHealth.error || summary.error || alerts.error || weather.error,
  )
  const advisories = buildAdvisories({
    irrigation: recommendations.data, cropHealth: cropHealth.data, summary: summary.data,
    alerts: alerts.data, weather: weather.data,
    irrigationError: Boolean(recommendations.error),
    cropHealthError: Boolean(cropHealth.error),
    summaryError: Boolean(summary.error),
    alertsError: Boolean(alerts.error),
    weatherError: Boolean(weather.error),
  }, mode)

  return (
    <div>
      <PageHeader
        visual="/images/field-sensor-pole.jpg"
        title="Field Command"
        subtitle="A short operating view: what needs attention, what the field is reporting, and what was authorised. Full records stay in their own modules."
        actions={<>
          <SourceTag source={status?.source} />
          <button className="text-link" onClick={() => { summary.reload(); moisture.reload(); irrigation.reload(); alerts.reload(); recommendations.reload(); cropHealth.reload(); weather.reload(); refresh() }}>Refresh</button>
        </>}
      />

      {advisoryIncomplete && <div className="mb-4 flex items-start gap-2 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-sm text-on-tertiary-container" role="status">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Advisories incomplete: one or more records could not be loaded.</p>
          <p className="mt-1 text-xs">Rule checks from unavailable sources are not included. Use Refresh to retry every advisory source before acting on the all-clear state.</p>
        </div>
      </div>}

      <ResourceView state={summary}>{(data) => <>
        <PrioritySection index="01" title="Attention now" note="Ranked by rule state, not by recency">
          <div className="attention-grid">
            {advisories.map((item, index) => <article key={item.id} className={`attention-item ${item.priority === 'act' ? 'is-act' : item.priority === 'watch' ? 'is-watch' : ''}`}>
              <p className="attention-kind">{item.kind}</p>
              <h3 className="attention-title">{item.title}</h3>
              <p className="attention-detail">{item.detail}</p>
              <div className="attention-foot">
                <span className="badge-neutral">{item.priority}</span>
                {item.action && (index === 0
                  ? <button className="btn-primary px-3" onClick={() => navigate(item.action!.path)}>
                      {item.action.label} <ArrowUpRight className="h-3 w-3" aria-hidden />
                    </button>
                  : <button className="text-link inline-flex items-center gap-1" onClick={() => navigate(item.action!.path)}>
                      {item.action.label} <ArrowUpRight className="h-3 w-3" aria-hidden />
                    </button>)}
              </div>
            </article>)}
            {advisories.length === 0 && <Card><p className="font-semibold text-deep">No threshold requires action from loaded records.</p><p className="mt-1 text-sm text-muted">Rule outputs remain available in their modules. Continue monitoring as new records arrive.</p></Card>}
          </div>
        </PrioritySection>

        <PrioritySection index="02" title="Field pulse" note="Latest stored values · provenance shown, never inferred">
          <div className="metric-strip">
            <div className="metric-cell">
              <p className="metric-name">Soil moisture</p>
              <p className="metric-value">{fmt.number(data.soil.average_moisture_pct)}<span className="ml-1 text-xs text-muted">%</span></p>
              <p className="metric-note">Latest week average</p>
            </div>
            <div className="metric-cell">
              <p className="metric-name">Indicative pH</p>
              <p className="metric-value">{fmt.number(data.soil.indicative_ph, 2)}</p>
              <p className="metric-note">Not a nutrient test</p>
            </div>
            <div className="metric-cell">
              <p className="metric-name">Water today</p>
              <p className="metric-value">{fmt.number(data.water.litres_today)}<span className="ml-1 text-xs text-muted">L</span></p>
              <p className="metric-note">{fmt.number(data.water.litres_week)} L this week</p>
            </div>
            <div className="metric-cell">
              <p className="metric-name">Pump state</p>
              <p className="metric-value">{data.water.pump_status}</p>
              <p className="metric-note">{data.energy.power_status} · {fmt.number(data.energy.voltage, 0)} V</p>
            </div>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card>
              <div className="mb-2 flex items-center justify-between"><h3 className="section-title">Soil moisture trend</h3><SourceTag source={moisture.data?.source} /></div>
              <ResourceView state={moisture}>{(series) => <TrendChart points={series.points} title="Moisture" unit="%" color="var(--color-primary)" type="area" height={200} />}</ResourceView>
            </Card>
            <Card>
              <h3 className="section-title">Field context</h3>
              <ul className="mt-3 space-y-3 text-sm">
                <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-muted"><Radio className="h-3.5 w-3.5" /> Active nodes</span><span className="mono font-semibold">{data.nodes.active}/{data.nodes.active + data.nodes.offline}</span></li>
                <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-muted"><Thermometer className="h-3.5 w-3.5" /> Temperature</span><span className="mono font-semibold">{fmt.number(data.soil.temperature_c)}°C</span></li>
                <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-muted"><Droplets className="h-3.5 w-3.5" /> Humidity</span><span className="mono font-semibold">{fmt.number(data.soil.humidity_pct)}%</span></li>
                <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-muted"><Gauge className="h-3.5 w-3.5" /> Energy intensity</span><span className="mono font-semibold">{fmt.number(data.energy.kwh_per_m3, 2)} kWh/m³</span></li>
              </ul>
              <button className="text-link mt-4 inline-flex items-center gap-1" onClick={() => navigate(mode === 'farmer' ? '/fields' : '/field-monitoring')}>{mode === 'farmer' ? 'See field profile' : 'Open sensor detail'} <ArrowUpRight className="h-3 w-3" aria-hidden /></button>
            </Card>
          </div>
        </PrioritySection>

        <PrioritySection index="03" title="Today’s record" note="Actions and events already recorded, not predictions">
          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <div className="mb-2 flex items-center justify-between"><h3 className="section-title">Irrigation cycles</h3><button className="text-link" onClick={() => navigate('/irrigation')}>Control</button></div>
              <ResourceView state={irrigation}>{(result) => <div>
                {result.items.slice(0, 5).map((row: any) => <div key={row.id} className="ledger-row">
                  <span><span className="font-semibold">Zone {row.zone_id}</span> · {fmt.number(row.litres)} L · {fmt.number(row.kwh, 3)} kWh</span>
                  <span className="ledger-time">{timeAgo(row.started_at)}</span>
                </div>)}
                {result.items.length === 0 && <p className="py-6 text-center text-sm text-muted">No cycles recorded.</p>}
              </div>}</ResourceView>
            </Card>
            <Card>
              <div className="mb-2 flex items-center justify-between"><h3 className="section-title">Recent alerts</h3><button className="text-link" onClick={() => navigate('/notifications')}>All alerts</button></div>
              <ResourceView state={alerts}>{(result) => <div>
                {result.items.slice(0, 5).map((alert: any) => <div key={alert.id} className="ledger-row">
                  <span className="flex min-w-0 items-start gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" aria-hidden /><span className="truncate">{alert.title}</span></span>
                  <span className="ledger-time">{timeAgo(alert.created_at)}</span>
                </div>)}
                {result.items.length === 0 && <p className="py-6 text-center text-sm text-muted">No alerts recorded.</p>}
              </div>}</ResourceView>
            </Card>
          </div>
        </PrioritySection>

        <PrioritySection index="04" title="Targets & boundaries" note="Read before acting on any saving or health claim">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="border-tertiary/40 bg-tertiary-container">
              <div className="flex items-start gap-3">
                <Leaf className="mt-0.5 h-4 w-4 shrink-0 text-amber" aria-hidden />
                <div>
                  <p className="label">Project target, not an achieved result</p>
                  <p className="text-lg font-semibold">At least {data.water.target.target_saving_pct}% less water</p>
                  <p className="mt-1 text-xs text-on-tertiary-container">Compared with a timer at the same soil-moisture band, with plants equally healthy. Verification requires measured litres from both beds.</p>
                </div>
              </div>
            </Card>
            <Card>
              <p className="label">Safety boundary</p>
              <p className="mt-2 text-sm">The PLC independently validates every pump command. A web request can be refused; it cannot override an interlock.</p>
            </Card>
          </div>
        </PrioritySection>
      </>}</ResourceView>
    </div>
  )
}
