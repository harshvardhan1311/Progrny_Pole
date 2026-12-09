import { useMemo, useState, type FormEvent } from 'react'
import { Bell, Check, Mail, MessageSquare, Send, Smartphone } from 'lucide-react'
import { Badge, Card, EmptyState, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, timeAgo } from '../lib/utils'

const CATEGORIES = [
  'DISEASE_RISK', 'ANIMAL_INTRUSION', 'LOW_VOLTAGE', 'PHASE_LOSS', 'OVERLOAD',
  'DRY_RUN', 'ABNORMAL_FLOW', 'RADIO_FALLBACK', 'NODE_OFFLINE', 'IRRIGATION', 'OTHER',
]
const CHANNELS = ['sms', 'push', 'email', 'inapp']

function channelIcon(channel: string) {
  if (channel === 'sms') return <MessageSquare className="h-4 w-4" aria-hidden />
  if (channel === 'email') return <Mail className="h-4 w-4" aria-hidden />
  if (channel === 'push') return <Smartphone className="h-4 w-4" aria-hidden />
  return <Bell className="h-4 w-4" aria-hidden />
}

export function Notifications() {
  const { toast, refresh, status, fields } = useApp()
  const { user, can } = useAuth()
  const alerts = useResource<any>('/api/alerts?limit=500', [], 10000)
  const recipients = useResource<any>(can('administrator') ? '/api/recipients' : null)

  const [category, setCategory] = useState('')
  const [alertStatus, setAlertStatus] = useState('')
  const [fieldId, setFieldId] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<any>(null)
  const [showRecipient, setShowRecipient] = useState(false)
  const [recipientForm, setRecipientForm] = useState({ name: '', channel: 'sms', target: '', categories: '*' })

  const items = alerts.data?.items ?? []
  const filtered = useMemo(() => items.filter((alert: any) => {
    const needle = query.trim().toLowerCase()
    return (!category || alert.category === category)
      && (!alertStatus || alert.status === alertStatus)
      && (!fieldId || String(alert.field_id ?? '') === fieldId)
      && (!needle || `${alert.title} ${alert.message} ${alert.device_id ?? ''}`.toLowerCase().includes(needle))
  }), [items, category, alertStatus, fieldId, query])

  const acknowledge = async (alert: any) => {
    try {
      await api.post('/api/alerts/acknowledge', { id: alert.id, by: user?.name || user?.email || 'operator' })
      toast(`Alert ${alert.id} acknowledged.`, 'success')
      setSelected(null); alerts.reload(); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const addRecipient = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/recipients', {
        name: recipientForm.name.trim(),
        channel: recipientForm.channel,
        target: recipientForm.target.trim(),
        categories: recipientForm.categories.split(',').map((item) => item.trim()).filter(Boolean),
      })
      toast('Recipient saved. Delivery still depends on server-side channel wiring.', 'success')
      setShowRecipient(false)
      setRecipientForm({ name: '', channel: 'sms', target: '', categories: '*' })
      recipients.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Notifications & Alert Routing"
        subtitle="Acknowledge recorded alerts and manage recipients. Storing a recipient does not prove an SMS, email or push message was delivered."
        actions={<><SourceTag source={status?.source} />{can('administrator') && <button className="btn-primary" onClick={() => setShowRecipient(true)}>Add recipient</button>}</>} />

      <ResourceView state={alerts}>{(data) => <>
        <div className="grid-kpi">
          <Card><p className="label">Alerts in scope</p><p className="text-2xl font-semibold">{data.items.length}</p><p className="text-xs text-muted">Last 500 records</p></Card>
          <Card><p className="label">Open</p><p className="text-2xl font-semibold text-error-strong">{data.items.filter((a: any) => a.status === 'new').length}</p></Card>
          <Card><p className="label">Acknowledged</p><p className="text-2xl font-semibold text-forest">{data.items.filter((a: any) => a.status === 'acknowledged').length}</p></Card>
          <Card><p className="label">Critical</p><p className="text-2xl font-semibold">{data.items.filter((a: any) => a.severity === 'critical').length}</p></Card>
        </div>

        <Card className="mt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Category"><select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {[...new Set([...CATEGORIES, ...data.items.map((a: any) => String(a.category))])].sort().map((value) => <option key={value} value={value}>{value}</option>)}
            </select></Field>
            <Field label="Status"><select className="input" value={alertStatus} onChange={(e) => setAlertStatus(e.target.value)}>
              <option value="">All statuses</option><option value="new">Open</option><option value="acknowledged">Acknowledged</option>
            </select></Field>
            <Field label="Field"><select className="input" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
              <option value="">All fields</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
            </select></Field>
            <Field label="Search"><input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, message or device" /></Field>
          </div>
          <p className="mt-3 text-xs text-muted">{filtered.length} of {data.items.length} alerts match the active filters.</p>
        </Card>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
          <Card>
            <h2 className="section-title mb-3">Alert register</h2>
            <SimpleTable columns={[
              { key: 'created_at', label: 'Time', render: (r) => fmt.date(r.created_at) },
              { key: 'severity', label: 'Severity', render: (r) => <Badge value={r.severity} /> },
              { key: 'category', label: 'Category' },
              { key: 'title', label: 'Alert' },
              { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
              { key: 'actions', label: 'Action', render: (r) => <div className="flex gap-1.5">
                <button className="btn-outline px-2 py-1 text-xs" onClick={() => setSelected(r)}>Details</button>
                {r.status === 'new' && <button className="btn-outline px-2 py-1 text-xs" onClick={() => acknowledge(r)}><Check className="h-3 w-3" /> Ack</button>}
              </div> },
            ]} rows={filtered.slice(0, 100)} empty="No alerts match these filters." />
          </Card>

          <Card className="h-fit">
            <h2 className="section-title mb-3">Recipient register</h2>
            {can('administrator') ? <ResourceView state={recipients}>{(result) => <div className="space-y-2">
              {result.items.map((recipient: any) => <div key={recipient.id} className="rounded-2xl border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold">{channelIcon(recipient.channel)} {recipient.name}</span>
                  <Badge value={recipient.active ? 'ACTIVE' : 'INACTIVE'} />
                </div>
                <p className="mt-1 break-all text-xs text-muted">{recipient.target}</p>
                <p className="mt-1 text-xs">Categories: {(recipient.categories ?? []).join(', ') || 'none'}</p>
              </div>)}
              {result.items.length === 0 && <p className="text-sm text-muted">No recipients configured.</p>}
            </div>}</ResourceView> : <p className="text-sm text-muted">Recipient management is administrator-only.</p>}
            <div className="mt-4 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-xs text-on-tertiary-container">
              <p className="flex items-center gap-2 font-semibold"><Send className="h-4 w-4" /> Delivery status</p>
              <p className="mt-1">In-app alerts are stored and shown here. SMS, email and push delivery require server-side gateway configuration; this page records recipients only and shows no delivery confirmation.</p>
            </div>
          </Card>
        </div>
      </>}</ResourceView>

      <Modal open={Boolean(selected)} title={`Alert ${selected?.id ?? ''}`} onClose={() => setSelected(null)}>
        {selected && <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Badge value={selected.severity} /><Badge value={selected.status} /><SourceTag source={selected.source} /></div>
          <p className="text-lg font-semibold">{selected.title}</p>
          <p>{selected.message}</p>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['Category', selected.category], ['Created', fmt.date(selected.created_at)],
              ['Field', selected.field_id ? `Field ${selected.field_id}` : '—'], ['Device', selected.device_id ?? '—'],
              ['Acknowledged by', selected.acknowledged_by ?? '—'], ['Acknowledged at', fmt.date(selected.acknowledged_at)],
            ].map(([label, value]) => <div key={label} className="rounded-2xl bg-canvas p-2"><dt className="label">{label}</dt><dd className="break-all font-medium">{value}</dd></div>)}
          </dl>
          {selected.meta && Object.keys(selected.meta).length > 0 && <div className="rounded-2xl bg-canvas p-3"><p className="label">Rule metadata</p><pre className="overflow-x-auto text-xs">{JSON.stringify(selected.meta, null, 2)}</pre></div>}
          <p className="text-xs text-muted">{timeAgo(selected.created_at)}</p>
          <div className="flex justify-end gap-2">
            <button className="btn-outline" onClick={() => setSelected(null)}>Close</button>
            {selected.status === 'new' && <button className="btn-primary" onClick={() => acknowledge(selected)}><Check className="h-4 w-4" /> Acknowledge</button>}
          </div>
        </div>}
      </Modal>

      <Modal open={showRecipient} title="Add notification recipient" onClose={() => setShowRecipient(false)}>
        <form className="space-y-3" onSubmit={addRecipient}>
          <Field label="Name"><input className="input" required value={recipientForm.name} onChange={(e) => setRecipientForm({ ...recipientForm, name: e.target.value })} /></Field>
          <Field label="Channel"><select className="input" value={recipientForm.channel} onChange={(e) => setRecipientForm({ ...recipientForm, channel: e.target.value })}>
            {CHANNELS.map((channel) => <option key={channel} value={channel}>{channel}</option>)}
          </select></Field>
          <Field label="Target" hint="Phone number, email address or in-app user reference"><input className="input" required value={recipientForm.target} onChange={(e) => setRecipientForm({ ...recipientForm, target: e.target.value })} /></Field>
          <Field label="Categories" hint="Comma-separated; use * for all categories"><input className="input" value={recipientForm.categories} onChange={(e) => setRecipientForm({ ...recipientForm, categories: e.target.value })} /></Field>
          <p className="text-xs text-muted">The recipient is a database record. No message is sent by this form.</p>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setShowRecipient(false)}>Cancel</button><button className="btn-primary" type="submit">Save recipient</button></div>
        </form>
      </Modal>
    </div>
  )
}
