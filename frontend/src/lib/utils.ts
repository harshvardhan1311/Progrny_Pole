export const fmt = {
  number: (value: unknown, digits = 1) =>
    value === null || value === undefined || value === '' ? '—' :
      Number(value).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 }),
  date: (value: unknown) => {
    if (!value) return '—'
    const date = new Date(typeof value === 'string' && !value.endsWith('Z') ? value + 'Z' : value as string)
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    })
  },
  time: (value: unknown) => fmt.date(value),
}

export function statusTone(status: unknown): 'ok' | 'warn' | 'bad' | 'neutral' {
  const value = String(status ?? '').toUpperCase()
  if (['ONLINE', 'CONNECTED', 'COMPLETED', 'OK', 'READY', 'ACKNOWLEDGED', 'ANALYZED'].includes(value)) return 'ok'
  if (['OFFLINE', 'DISCONNECTED', 'CRITICAL', 'FAULT', 'HIGH', 'NOT_READY', 'MODEL_UNAVAILABLE', 'BLOCKED'].includes(value)) return 'bad'
  if (['WARNING', 'PENDING', 'PENDING_ANALYSIS', 'AWAITING_CONFIGURATION', 'MEDIUM', 'RUNNING', 'EXPERIMENTAL'].includes(value)) return 'warn'
  return 'neutral'
}

export function humanStatus(value: unknown) {
  return String(value ?? '—').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())
}

export function sourceLabel(source: unknown) {
  if (source === 'demo') return 'DEMO'
  if (source === 'hardware') return 'HARDWARE'
  return source ? String(source).toUpperCase() : 'DATABASE'
}

export function timeAgo(value: unknown) {
  if (!value) return 'never'
  const diff = Date.now() - new Date(String(value).endsWith('Z') ? String(value) : String(value) + 'Z').getTime()
  if (Number.isNaN(diff)) return 'unknown'
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

export function toNumber(value: unknown, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
