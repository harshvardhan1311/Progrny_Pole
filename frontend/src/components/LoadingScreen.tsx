import { useEffect, useState } from 'react'
import { Leaf, ShieldCheck } from 'lucide-react'

const STAGES = [
  'Restoring your session',
  'Reading field context',
  'Preparing ranked advisories',
]

export function LoadingScreen() {
  const [stage, setStage] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, STAGES.length - 1))
    }, 420)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="loading-screen" role="status" aria-live="polite" aria-label="Project Progeny is loading">
      <div className="loading-card">
        <div className="loading-brand">
          <span className="loading-mark"><Leaf className="h-5 w-5" aria-hidden /></span>
          <div>
            <p className="loading-wordmark">PROJECT PROGENY</p>
            <p className="loading-submark">Tonal field workspace</p>
          </div>
        </div>

        <div className="loading-progress" aria-hidden>
          <svg viewBox="0 0 120 120" focusable="false">
            <circle className="loading-track" cx="60" cy="60" r="52" />
            <circle className="loading-ring" cx="60" cy="60" r="52" />
          </svg>
          <span className="loading-step">0{stage + 1}<span>/0{STAGES.length}</span></span>
        </div>

        <h1>Sense. Transmit. Decide.</h1>
        <p className="loading-stage">{STAGES[stage]}…</p>

        <div className="loading-steps" aria-hidden>
          {STAGES.map((label, index) => (
            <span key={label} className={index === stage ? 'is-current' : index < stage ? 'is-done' : ''} />
          ))}
        </div>

        <p className="loading-note">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
          The pump-house PLC keeps final safety authority.
        </p>
      </div>
    </div>
  )
}
