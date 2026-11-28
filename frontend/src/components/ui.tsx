import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import { humanStatus, sourceLabel, statusTone } from '../lib/utils'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`sheet p-4 sm:p-5 ${className}`}>{children}</section>
}

export function PageHeader({ title, subtitle, actions, visual }: {
  title: string; subtitle?: string; actions?: ReactNode; visual?: string
}) {
  const visualStyle = visual ? { '--page-visual': `url("${visual}")` } as CSSProperties : undefined
  return (
    <header className={`page-head ${visual ? 'page-head--visual' : ''}`} style={visualStyle}>
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function PrioritySection({ index, title, note, children }: {
  index: string; title: string; note?: string; children: ReactNode
}) {
  return (
    <section className="priority-section">
      <div className="priority-head">
        <span className="priority-index">{index}</span>
        <h2 className="priority-title">{title}</h2>
        {note && <span className="priority-note">{note}</span>}
      </div>
      {children}
    </section>
  )
}

export function Badge({ value, label }: { value: unknown; label?: string }) {
  const tone = statusTone(value)
  const className = tone === 'ok' ? 'badge-ok' : tone === 'warn' ? 'badge-warn' : tone === 'bad' ? 'badge-bad' : 'badge-neutral'
  return <span className={className}>{label ?? humanStatus(value)}</span>
}

export function SourceTag({ source }: { source?: string }) {
  if (!source) return null
  const demo = source.toLowerCase().includes('demo')
  return <span className={demo ? 'badge-demo' : 'badge-neutral'} title="Data provenance">{sourceLabel(source)}</span>
}

export function KpiCard({ title, value, unit, note, tone = 'neutral', icon }: {
  title: string; value: unknown; unit?: string; note?: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'bad'; icon?: ReactNode
}) {
  const accent = tone === 'bad' ? 'text-error-strong' : tone === 'warn' ? 'text-on-tertiary-container' : tone === 'ok' ? 'text-forest' : 'text-deep'
  return (
    <Card className="metric relative overflow-hidden">
      <div className="flex items-start justify-between gap-2">
        <p className="label mb-0">{title}</p>
        {icon && <span className="text-leaf" aria-hidden>{icon}</span>}
      </div>
      <p className={`mt-2 text-3xl font-normal tracking-[-0.02em] tabular-nums ${accent}`}>
        {String(value ?? '—')}{unit && <span className="ml-1 text-xs font-medium text-muted">{unit}</span>}
      </p>
      {note && <p className="mt-1 text-[11px] text-muted">{note}</p>}
    </Card>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center gap-2 py-8 text-sm text-muted" role="status">
    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> {label}
  </div>
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="flex flex-col gap-2 rounded-2xl border border-danger/30 bg-error-container p-4 text-sm text-on-error-container" role="alert">
    <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" aria-hidden /> {message}</span>
    {retry && <button type="button" className="btn-outline self-start" onClick={retry}>Try again</button>}
  </div>
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line bg-canvas/60 px-4 py-10 text-center">
    <p className="font-semibold text-deep">{title}</p>
    <p className="mx-auto mt-1 max-w-md text-sm text-muted">{message}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
}

export function Modal({ open, title, onClose, children }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusables = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]'))
        .filter((element) => !element.hasAttribute('disabled') && element.tabIndex >= 0)
      if (!focusables.length) {
        event.preventDefault()
        dialogRef.current.focus({ preventScroll: true })
        return
      }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
        return
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true })
    }
  }, [open])

  if (!open) return null
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-deep/40 p-3" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div ref={dialogRef} tabIndex={-1} className="max-h-[92vh] w-full max-w-lg overflow-auto rounded-3xl bg-card p-5 shadow-xl" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" className="rounded-2xl p-2 text-muted hover:bg-canvas" onClick={onClose} aria-label="Close dialog"><X className="h-4 w-4" /></button>
      </div>
      {children}
    </div>
  </div>
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block">
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
}

export function ResourceView<T>({ state, children }: {
  state: { data: T | null; error: string | null; loading: boolean; reload: () => void }
  children: (data: T) => ReactNode
}) {
  if (state.loading && !state.data) return <Loading />
  if (state.error) return <ErrorBox message={state.error} retry={state.reload} />
  if (!state.data) return <EmptyState title="No data" message="Connect a source or enable demo mode." action={<button className="btn-outline" onClick={state.reload}>Retry</button>} />
  return <>{children(state.data)}</>
}

export function SimpleTable({ columns, rows, empty = 'No records yet.' }: {
  columns: { key: string; label: string; render?: (row: any) => ReactNode }[];
  rows: any[]; empty?: string
}) {
  if (!rows.length) return <EmptyState title="Nothing to show" message={empty} />
  return <div className="overflow-x-auto" role="region" aria-label="Scrollable table" tabIndex={0}>
    <table className="table">
      <thead><tr>{columns.map((col) => <th key={col.key} scope="col">{col.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.id ?? index}>
        {columns.map((col) => <td key={col.key}>{col.render ? col.render(row) : String(row[col.key] ?? '—')}</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}
