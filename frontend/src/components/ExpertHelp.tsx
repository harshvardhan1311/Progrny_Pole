import { useState, type FormEvent } from 'react'
import { Field } from './ui'

const CROPS = ['Wheat', 'Rice', 'Cotton', 'Vegetables', 'Other']
const ISSUES = ['Water', 'Pest/disease', 'Soil', 'Equipment', 'Other']

export function ExpertHelp({ onClose }: { onClose: () => void }) {
  const [crop, setCrop] = useState(CROPS[0])
  const [issue, setIssue] = useState(ISSUES[0])
  const [question, setQuestion] = useState('')
  const [callback, setCallback] = useState('')
  const [prepared, setPrepared] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setPrepared(true)
  }

  return (
    <section className="mt-3 rounded-2xl border border-line bg-canvas p-4" aria-label="Expert help demo">
      <div className="flex items-center justify-between gap-2">
        <div><p className="rail-kicker text-deep">Expert help</p><h3 className="section-title">Guided help mock</h3></div>
        <button className="btn-outline py-1 text-xs" onClick={onClose}>Back to Ask</button>
      </div>
      <p className="mt-2 text-xs text-muted">No live expert or model is connected. This prepares a request for demonstration only.</p>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <Field label="Crop"><select className="input" value={crop} onChange={(e) => setCrop(e.target.value)}>{CROPS.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Issue"><select className="input" value={issue} onChange={(e) => setIssue(e.target.value)}>{ISSUES.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Question"><textarea className="input min-h-24" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What do you need help with?" /></Field>
        <Field label="Preferred callback time" hint="Optional; no call is booked"><input className="input" value={callback} onChange={(e) => setCallback(e.target.value)} placeholder="e.g. tomorrow morning" /></Field>
        <button className="btn-primary w-full" type="submit">Prepare request</button>
      </form>
      {prepared && <div className="mt-3 rounded-2xl border border-forest bg-forest/10 p-3 text-xs text-forest" role="status">
        Request prepared for {crop} · {issue}. Demo only; no expert has been contacted.
      </div>}
      <p className="mt-3 text-[11px] text-muted">For disease questions, image classification is unavailable (MODEL_UNAVAILABLE). Expert verification stays with a person.</p>
    </section>
  )
}
