import { useMemo, useState } from 'react'
import { Camera, Check, ShieldAlert } from 'lucide-react'
import { Badge, Card, EmptyState, Field, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Intrusion() {
  const { toast, fields, status } = useApp()
  const events = useResource<any>('/api/intrusion/events', [], 15000)
  const [fieldId, setFieldId] = useState('')
  const [severity, setSeverity] = useState('')
  const [ack, setAck] = useState('')
  const [days, setDays] = useState('30')

  const filtered = useMemo(() => {
    const since = Date.now() - Number(days) * 86400000
    return (events.data?.items ?? []).filter((event: any) => {
      const ts = new Date(event.created_at).getTime()
      return (!fieldId || String(event.field_id) === fieldId)
        && (!severity || event.severity === severity)
        && (ack !== 'open' || !event.acknowledged)
        && (ack !== 'acknowledged' || event.acknowledged)
        && (Number.isNaN(ts) || ts >= since)
    })
  }, [events.data, fieldId, severity, ack, days])

  const acknowledge = async (id: number) => {
    try {
      await api.post(`/api/intrusion/${id}/acknowledge`)
      toast('Intrusion event acknowledged.', 'success'); events.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Animal Intrusion & Field Security"
        visual="/images/perimeter-security-camera.webp"
        subtitle="PIR and camera events with timestamps and field identity. Deterrent activation is never treated as proof that intrusion was prevented."
        actions={<SourceTag source={status?.source} />} />
      <ResourceView state={events}>{(data) => <>
        <Card className="mb-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Field"><select className="input" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
              <option value="">All fields</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
            </select></Field>
            <Field label="Severity"><select className="input" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="">All severities</option><option value="warning">Warning</option><option value="critical">Critical</option>
            </select></Field>
            <Field label="Acknowledgement"><select className="input" value={ack} onChange={(e) => setAck(e.target.value)}>
              <option value="">All events</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option>
            </select></Field>
            <Field label="Period"><select className="input" value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="3650">All time</option>
            </select></Field>
          </div>
          <p className="mt-3 text-xs text-muted">{filtered.length} of {data.items.length} events match these filters.</p>
        </Card>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <h2 className="section-title mb-3">Event gallery</h2>
            {filtered.length === 0 ? <EmptyState title="No matching events" message="Adjust the filters or wait for hardware/demo events." /> : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((event: any) => <article key={event.id} className="overflow-hidden rounded-2xl border border-line">
                  <div className="grid h-36 place-items-center bg-canvas text-muted">
                    {event.photo_path
                      ? <img src={`/media/${encodeURIComponent(String(event.photo_path).split(/[\\/]/).pop() ?? '')}`} alt={`Intrusion ${event.id}`} className="h-full w-full object-cover" />
                      : <span className="flex flex-col items-center gap-1 text-xs"><Camera className="h-5 w-5" /> No photograph attached</span>}
                  </div>
                  <div className="space-y-2 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2"><span className="font-semibold">{fmt.date(event.created_at)}</span><Badge value={event.acknowledged ? 'ACKNOWLEDGED' : event.severity} /></div>
                    <p>Field {event.field_id ?? '—'} · Node {event.device_id ?? '—'}</p>
                    <p className="text-muted">Source: {event.source} · {JSON.stringify(event.detail ?? {})}</p>
                    {!event.acknowledged && <button className="btn-outline py-1 text-xs" onClick={() => acknowledge(event.id)}><Check className="h-3.5 w-3.5" /> Acknowledge</button>}
                  </div>
                </article>)}
              </div>
            )}
          </Card>
          <div className="space-y-4">
            <Card>
              <h2 className="section-title mb-2">Deterrent status</h2>
              <div className="rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-sm text-on-tertiary-container">
                <ShieldAlert className="mb-2 h-5 w-5" aria-hidden />
                Warning lights or audio deterrents, where connected, are recorded as activation events only. They do not prove animals were kept out.
              </div>
              <p className="mt-3 text-xs text-muted">Deterrent hardware is not configured in this deployment. No device state is fabricated.</p>
            </Card>
            <Card>
              <h2 className="section-title mb-2">Event sources</h2>
              <ul className="space-y-2 text-sm">
                <li className="flex justify-between"><span>PIR motion</span><Badge value={data.items.some((e: any) => e.device_id) ? 'REPORTED' : 'AWAITING_CONFIGURATION'} /></li>
                <li className="flex justify-between"><span>Camera gateway</span><Badge value={data.items.some((e: any) => e.photo_path) ? 'REPORTED' : 'AWAITING_CONFIGURATION'} /></li>
                <li className="flex justify-between"><span>LoRa event messages</span><Badge value="AWAITING_CONFIGURATION" /></li>
              </ul>
            </Card>
          </div>
        </div>
      </>}</ResourceView>
    </div>
  )
}
