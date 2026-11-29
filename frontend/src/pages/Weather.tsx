import { useState } from 'react'
import { AlertTriangle, CloudRain, CloudSun, Thermometer, Wind } from 'lucide-react'
import { MultiLineChart, TrendChart } from '../components/charts'
import { Badge, Card, KpiCard, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Weather() {
  const { status } = useApp()
  const [hours, setHours] = useState('168')
  const weather = useResource<any>(`/api/weather?hours=${hours}`, [hours], 15000)
  const summary = useResource<any>('/api/analytics/summary', [], 30000)
  const observations = weather.data?.observations ?? []
  const latest = observations.at(-1)

  const advisories: { label: string; tone: 'warn' | 'bad' | 'ok'; text: string }[] = []
  if (latest) {
    if (latest.rainfall_mm >= 2) advisories.push({ label: 'Irrigation postponement', tone: 'warn', text: `${fmt.number(latest.rainfall_mm, 1)} mm rainfall recorded; check soil moisture before irrigating.` })
    if (latest.humidity >= 90) advisories.push({ label: 'Excessive humidity', tone: 'warn', text: `Humidity ${fmt.number(latest.humidity, 0)}%; improve airflow and inspect crops.` })
    if (latest.temperature >= 8 && latest.temperature <= 26 && latest.humidity >= 85) advisories.push({ label: 'Disease-conducive weather', tone: 'bad', text: 'Temperature and humidity are in a disease-conducive band. This is a weather risk, not a confirmed detection.' })
    if (latest.temperature < 5 || latest.temperature > 38) advisories.push({ label: 'Abnormal temperature', tone: 'bad', text: `Temperature ${fmt.number(latest.temperature)} °C is outside the usual operating band.` })
    if (summary.data && Number(summary.data.soil.average_moisture_pct) < 30) advisories.push({ label: 'Potential irrigation requirement', tone: 'warn', text: 'Average soil moisture is below 30%. Confirm with the irrigation rules before requesting water.' })
  }
  if (!advisories.length) advisories.push({ label: 'No advisory', tone: 'ok', text: 'No configured advisory threshold was exceeded in the latest observation.' })

  return (
    <div>
      <PageHeader title="Weather & Environmental Intelligence"
        subtitle="Local field observations are the source for actual conditions. External forecasts are labelled separately and remain unconfigured until a provider is connected."
        actions={<><SourceTag source={status?.source} /><select aria-label="Weather history range" className="input w-40" value={hours} onChange={(e) => setHours(e.target.value)}>
          <option value="72">Last 72 hours</option><option value="168">Last 7 days</option><option value="720">Last 30 days</option>
        </select></>} />

      <ResourceView state={weather}>{(data) => <>
        <div className="grid-kpi">
          <KpiCard title="Temperature" value={fmt.number(latest?.temperature)} unit="°C" note="Measured field/environment record" icon={<Thermometer className="h-4 w-4" />} />
          <KpiCard title="Relative humidity" value={fmt.number(latest?.humidity)} unit="%" icon={<CloudSun className="h-4 w-4" />} />
          <KpiCard title="Rainfall" value={fmt.number(latest?.rainfall_mm, 1)} unit="mm" note="Where a rain source is connected" icon={<CloudRain className="h-4 w-4" />} />
          <KpiCard title="Wind speed" value={fmt.number(latest?.wind_kph)} unit="km/h" note="Where an anemometer is connected" icon={<Wind className="h-4 w-4" />} />
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <div className="mb-2 flex items-center justify-between"><h2 className="section-title">Temperature &amp; humidity history</h2><SourceTag source={weather.data?.source ?? status?.source} /></div>
            <MultiLineChart height={280} unit="" series={[
              { name: 'Temperature °C', color: '#D9534F', points: observations.map((row: any) => ({ ts: row.ts, value: row.temperature })) },
              { name: 'Humidity %', color: '#245B45', points: observations.map((row: any) => ({ ts: row.ts, value: row.humidity })) },
            ]} />
          </Card>
          <Card>
            <h2 className="section-title mb-3">Advisories</h2>
            <ul className="space-y-2">{advisories.map((item) => <li key={item.label} className={`rounded-2xl border p-3 ${item.tone === 'bad' ? 'border-danger/30 bg-danger/5' : item.tone === 'warn' ? 'border-tertiary/40 bg-tertiary-container' : 'border-forest/30 bg-forest/5'}`}>
              <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden /><p className="text-sm font-semibold">{item.label}</p></div>
              <p className="mt-1 text-xs text-muted">{item.text}</p>
            </li>)}</ul>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card><h2 className="section-title mb-2">Rainfall</h2><TrendChart points={observations.map((row: any) => ({ ts: row.ts, value: row.rainfall_mm }))} title="Rainfall" unit="mm" color="var(--color-leaf)" height={190} /></Card>
          <Card><h2 className="section-title mb-2">Wind speed</h2><TrendChart points={observations.map((row: any) => ({ ts: row.ts, value: row.wind_kph }))} title="Wind" unit="km/h" color="var(--color-tertiary)" height={190} /></Card>
          <Card><h2 className="section-title mb-2">Leaf wetness</h2><TrendChart points={observations.map((row: any) => ({ ts: row.ts, value: row.leaf_wetness_hours }))} title="Leaf wetness" unit="h" color="var(--color-primary)" height={190} /></Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Card><h2 className="section-title mb-2">External forecast</h2>
            <div className="rounded-2xl border border-line bg-canvas p-4"><Badge value={data.forecast.status} />
              <p className="mt-2 text-sm text-muted">{data.forecast.status === 'CONNECTED' ? `${data.forecast.items.length} forecast rows supplied by the configured provider.` : 'No weather API is configured. No forecast values are displayed.'}</p>
            </div>
            <p className="mt-3 text-xs text-muted">Forecast rows, when present, are labelled as external weather-provider data and never replace local field sensor readings.</p>
          </Card>
          <Card><h2 className="section-title mb-2">Observation register</h2>
            <div className="max-h-64 overflow-y-auto">{observations.slice().reverse().slice(0, 20).map((row: any) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 py-2 text-xs">
              <span>{fmt.date(row.ts)}</span><span>{fmt.number(row.temperature)} °C · {fmt.number(row.humidity, 0)}% RH · {fmt.number(row.rainfall_mm, 1)} mm</span><SourceTag source={row.source} />
            </div>)}</div>
          </Card>
        </div>
      </>}</ResourceView>
    </div>
  )
}
