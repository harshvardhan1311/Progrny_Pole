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
