import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Sparkles, X } from 'lucide-react'
import { ExpertHelp } from './ExpertHelp'
import { ErrorBox } from './ui'
import { answerQuestion, buildAdvisories, SUGGESTED_QUESTIONS, type AdviceContext } from '../lib/advice'
import type { Mode } from '../lib/role'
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

export function AdvisoryDrawer({ open, mode, onClose, onCountChange, pendingQuestion, onQuestionHandled }: {
  open: boolean
  mode: Mode
  onClose: () => void
  onCountChange?: (count: number) => void
  pendingQuestion?: string
  onQuestionHandled?: () => void
}) {
  const irrigation = useResource<any>('/api/irrigation/recommendations', [], 15000)
  const cropHealth = useResource<any>('/api/crop-health', [], 30000)
  const summary = useResource<any>('/api/analytics/summary', [], 30000)
  const alerts = useResource<any>('/api/alerts?limit=6', [], 15000)
  const weather = useResource<any>('/api/weather?hours=24', [], 30000)
  const [tab, setTab] = useState<'advice' | 'ask'>(mode === 'farmer' ? 'ask' : 'advice')
  const [question, setQuestion] = useState('')
  const [expertOpen, setExpertOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([{
    id: 'welcome',
    role: 'system',
    text: 'I answer simple farm questions from current PROGENY records and configured rules. No model is connected.',
    basis: 'Rule-based assistant · no model connected',
  }])
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const adviceTabRef = useRef<HTMLButtonElement>(null)
  const askTabRef = useRef<HTMLButtonElement>(null)
  const expertButtonRef = useRef<HTMLButtonElement>(null)
  const wasExpertOpen = useRef(false)
  const handledQuestionRef = useRef('')

  const context: AdviceContext = useMemo(() => ({
    irrigation: irrigation.data, cropHealth: cropHealth.data, summary: summary.data,
    alerts: alerts.data, weather: weather.data,
    irrigationError: Boolean(irrigation.error), cropHealthError: Boolean(cropHealth.error),
    summaryError: Boolean(summary.error), alertsError: Boolean(alerts.error),
    weatherError: Boolean(weather.error),
  }), [
    irrigation.data, irrigation.error, cropHealth.data, cropHealth.error,
    summary.data, summary.error, alerts.data, alerts.error, weather.data, weather.error,
  ])
  const advisories = useMemo(() => buildAdvisories(context, mode), [context, mode])
  const failedResources = [
    { label: 'irrigation recommendations', state: irrigation },
    { label: 'crop health', state: cropHealth },
    { label: 'analytics summary', state: summary },
    { label: 'alerts', state: alerts },
    { label: 'weather observations', state: weather },
  ].filter(({ state }) => Boolean(state.error))

  useEffect(() => { onCountChange?.(advisories.length) }, [advisories.length, onCountChange])
  useEffect(() => { setTab(mode === 'farmer' ? 'ask' : 'advice') }, [mode])
  useEffect(() => {
    if (!open) {
      wasExpertOpen.current = false
      setExpertOpen(false)
      return
    }
    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    if (expertOpen && !wasExpertOpen.current) {
      panelRef.current?.querySelector<HTMLElement>('[aria-label="Expert help demo"] select')?.focus()
    }
    if (!expertOpen && wasExpertOpen.current) expertButtonRef.current?.focus()
    wasExpertOpen.current = expertOpen
  }, [open, expertOpen])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]'))
        .filter((element) => !element.hasAttribute('disabled') && element.tabIndex >= 0)
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (!panelRef.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); return }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const ask = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const answer = answerQuestion(trimmed, context, mode)
    setMessages((current) => [
      ...current.slice(-5),
      { id: crypto.randomUUID(), role: 'user', text: trimmed },
      { id: crypto.randomUUID(), role: 'system', text: answer.text, basis: answer.basis, boundary: answer.boundary },
    ])
    setQuestion('')
  }, [context, mode])

  useEffect(() => {
    if (!pendingQuestion) handledQuestionRef.current = ''
  }, [pendingQuestion])

  useEffect(() => {
    if (!open || !pendingQuestion || handledQuestionRef.current === pendingQuestion) return
    handledQuestionRef.current = pendingQuestion
    setTab('ask')
    ask(pendingQuestion)
    onQuestionHandled?.()
  }, [open, pendingQuestion, ask, onQuestionHandled])

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = tab === 'advice' ? 'ask' : 'advice'
    setTab(next)
    if (next === 'advice') adviceTabRef.current?.focus()
    else askTabRef.current?.focus()
  }

  if (!open) return null
  return <>
    <div className="drawer-scrim" aria-hidden="true" onClick={onClose} />
    <div ref={panelRef} className="drawer-panel" role="dialog" aria-modal="true" aria-label="Advisory and help">
      <div className="drawer-head">
        <div><p className="rail-kicker">Advisory desk</p><h2 className="rail-title">Advisory & Help</h2></div>
        <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="Close advisory panel"><X className="h-4 w-4" /></button>
      </div>
      <div className="rail-tabs" role="tablist" aria-label="Advisory views" onKeyDown={onTabKeyDown}>
        <button ref={adviceTabRef} id="advice-tab" role="tab" aria-controls="advice-panel" aria-selected={tab === 'advice'} tabIndex={tab === 'advice' ? 0 : -1} className={`rail-tab ${tab === 'advice' ? 'is-active' : ''}`} onClick={() => setTab('advice')}>Advice</button>
        <button ref={askTabRef} id="ask-tab" role="tab" aria-controls="ask-panel" aria-selected={tab === 'ask'} tabIndex={tab === 'ask' ? 0 : -1} className={`rail-tab ${tab === 'ask' ? 'is-active' : ''}`} onClick={() => setTab('ask')}>Ask</button>
      </div>
      <div className="rail-body">
        {failedResources.length > 0 && <div className="mb-3 space-y-2">
          {failedResources.map(({ label, state }) => <ErrorBox key={label} message={`Could not load ${label}: ${state.error}`} retry={state.reload} />)}
          <p className="text-xs text-muted">Some records could not be loaded, so this list and answers may be incomplete.</p>
        </div>}
        {tab === 'advice' ? <div id="advice-panel" aria-labelledby="advice-tab" tabIndex={0} role="tabpanel" aria-label="Advice">
        {advisories.length === 0 && failedResources.length === 0
          ? <div className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">No threshold requires attention in the current records. Rule outputs remain available in each module.</div>
          : advisories.map((item) => <article key={item.id} className={`advice-card ${item.priority === 'act' ? 'is-act' : item.priority === 'watch' ? 'is-watch' : ''}`}>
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
          <div className="practice-list">{PRACTICES.map((practice) => <div key={practice.title} className="practice-item">
            <p className="font-semibold text-deep">{practice.title}</p><p>{practice.text}</p>
          </div>)}</div>
          <p className="mt-3 text-[10px] leading-snug text-muted">Practices are methods supported by the platform, not guarantees of outcome.</p>
        </details>
      </div> : <div id="ask-panel" aria-labelledby="ask-tab" tabIndex={0} role="tabpanel" aria-label="Ask">
        <div className="assistant-note"><strong>Help assistant.</strong> Rule-based, no model connected. Answers come from stored records and configured rules.</div>
        {expertOpen ? <ExpertHelp onClose={() => setExpertOpen(false)} /> : <>
          <button ref={expertButtonRef} className="btn-outline mt-3 w-full" onClick={() => { setExpertOpen(true) }}>Need a person? Open expert help (demo)</button>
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
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); ask(question) }} className="flex gap-2">
            <label className="sr-only" htmlFor="assistant-question">Ask a farm question</label>
            <input id="assistant-question" className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about fields, crops, irrigation…" />
            <button className="btn-primary px-3" type="submit" aria-label="Send question"><Sparkles className="h-4 w-4" /></button>
          </form>
        </>}
      </div>}</div>
    </div>
  </>
}
