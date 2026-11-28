import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Sparkles, X } from 'lucide-react'
import { buildAdvisories, answerQuestion, SUGGESTED_QUESTIONS, type AdviceContext } from '../lib/advice'
import { useResource } from '../lib/useResource'

type Message = { id: string; role: 'system' | 'user'; text: string; basis?: string; boundary?: string }

const PRACTICES = [
  {
    title: 'Sensor-guided irrigation',
    text: 'Start from zone moisture thresholds, then let the PLC validate power, flow and interlocks. This platform records the decision trail.',
  },
  {
    title: 'Weather-triggered scouting',
    text: 'Use temperature, humidity and leaf wetness to decide when to inspect crops. Weather rules produce risk, never image confirmation.',
  },
]

export function AdvisoryRail({ onClose, onCountChange }: {
  onClose: () => void
  onCountChange?: (count: number) => void
}) {
  const irrigation = useResource<any>('/api/irrigation/recommendations', [], 15000)
  const cropHealth = useResource<any>('/api/crop-health', [], 30000)
  const summary = useResource<any>('/api/analytics/summary', [], 30000)
  const alerts = useResource<any>('/api/alerts?limit=6', [], 15000)
  const weather = useResource<any>('/api/weather?hours=24', [], 30000)
  const [tab, setTab] = useState<'advice' | 'assistant'>('advice')
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Message[]>([{
    id: 'welcome',
    role: 'system',
    text: 'I answer from current PROGENY records and configured rules. I do not generate diagnoses, yield forecasts or achieved savings.',
    basis: 'Rule-based assistant · no model connected',
  }])

  const context: AdviceContext = useMemo(() => ({
    irrigation: irrigation.data, cropHealth: cropHealth.data, summary: summary.data,
    alerts: alerts.data, weather: weather.data,
  }), [irrigation.data, cropHealth.data, summary.data, alerts.data, weather.data])

  const advisories = useMemo(() => buildAdvisories(context), [context])
  const loading = irrigation.loading && !irrigation.data && !cropHealth.data && !summary.data

  useEffect(() => { onCountChange?.(advisories.length) }, [advisories.length, onCountChange])

  const ask = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const answer = answerQuestion(trimmed, context)
    setMessages((current) => [
      ...current.slice(-5),
      { id: crypto.randomUUID(), role: 'user', text: trimmed },
      { id: crypto.randomUUID(), role: 'system', text: answer.text, basis: answer.basis, boundary: answer.boundary },
    ])
    setQuestion('')
  }

  const submit = (event: FormEvent) => { event.preventDefault(); ask(question) }

  return (
    <div className="advisory-rail h-full">
      <div className="rail-head">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="rail-kicker">Advisory desk</p>
            <h2 className="rail-title">Today’s decisions</h2>
          </div>
          <button className="rounded-2xl border border-white/25 p-1.5 text-white/80 hover:bg-white/10 xl:hidden" onClick={onClose} aria-label="Close advisory panel"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-2 text-[10.5px] leading-snug text-white">Ranked by what needs attention first. Every item carries its basis.</p>
      </div>

      <div className="rail-tabs" role="tablist" aria-label="Advisory views">
        <button role="tab" aria-selected={tab === 'advice'} className={`rail-tab ${tab === 'advice' ? 'is-active' : ''}`} onClick={() => setTab('advice')}>Advice</button>
        <button role="tab" aria-selected={tab === 'assistant'} className={`rail-tab ${tab === 'assistant' ? 'is-active' : ''}`} onClick={() => setTab('assistant')}>Assistant</button>
      </div>

      <div className="rail-body">
        {tab === 'advice' ? <div role="tabpanel" aria-label="Advice">
          {loading && <div className="space-y-2">{[0, 1, 2].map((key) => <div key={key} className="skeleton h-24" />)}</div>}

          {!loading && advisories.length === 0 && <div className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
            No threshold requires attention in the current records. The rule outputs remain available in each module.
          </div>}

          {advisories.map((item) => <article key={item.id} className={`advice-card ${item.priority === 'act' ? 'is-act' : item.priority === 'watch' ? 'is-watch' : ''}`}>
            <p className="advice-kind">{item.kind} · {item.priority}</p>
            <h3 className="advice-title">{item.title}</h3>
            <p className="advice-text">{item.detail}</p>
            <p className="advice-evidence">Basis: {item.evidence.join(' · ')}<br />Source: {item.provenance}</p>
            {item.action && <Link className="text-link mt-2 inline-flex items-center gap-1" to={item.action.path}>
              {item.action.label} <ArrowUpRight className="h-3 w-3" aria-hidden />
            </Link>}
          </article>)}

          <details className="practice-box mt-3">
            <summary>Current practices used here</summary>
            <div className="practice-list">
              {PRACTICES.map((practice) => <div key={practice.title} className="practice-item">
                <p className="font-semibold text-deep">{practice.title}</p>
                <p>{practice.text}</p>
              </div>)}
            </div>
            <p className="mt-3 text-[10px] leading-snug text-muted">Practices are methods supported by the platform, not guarantees of outcome.</p>
          </details>
        </div> : <div role="tabpanel" aria-label="Assistant">
          <div className="assistant-note"><strong>Rule-based assistant.</strong> No model is connected. Answers are derived from the same records and rules shown elsewhere in PROGENY.</div>
          <div className="assistant-log" aria-live="polite">
            {messages.map((message) => <div key={message.id} className={`assistant-msg ${message.role === 'user' ? 'is-user' : 'is-system'}`}>
              {message.text}
              {message.role === 'system' && (message.basis || message.boundary) && <small>
                {message.basis && <>Basis: {message.basis}<br /></>}
                {message.boundary && <>Boundary: {message.boundary}</>}
              </small>}
            </div>)}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((prompt) => <button key={prompt} type="button" className="prompt-chip" onClick={() => ask(prompt)}>{prompt}</button>)}
          </div>
          <form onSubmit={submit} className="flex gap-2">
            <label className="sr-only" htmlFor="assistant-question">Ask the farm assistant</label>
            <input id="assistant-question" className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about current records…" />
            <button className="btn-primary px-3" type="submit" aria-label="Send question"><Sparkles className="h-4 w-4" /></button>
          </form>
        </div>}
      </div>
    </div>
  )
}
