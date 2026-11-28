import { useMemo, useState, type FormEvent } from 'react'
import { Cpu, KeyRound, Radio, Server, ShieldCheck } from 'lucide-react'
import { Badge, Card, EmptyState, Field, KpiCard, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, timeAgo } from '../lib/utils'

const KINDS = ['node', 'gateway', 'plc', 'meter', 'camera', 'tester']

function capabilitiesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (value && typeof value === 'object') return Object.entries(value as Record<string, unknown>)
    .filter(([, enabled]) => Boolean(enabled)).map(([name]) => name)
  return []
}

function parseObject(value: string, label: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    throw new Error(`${label} must be a JSON object`)
  }
}

export function Devices() {
  const { toast, status } = useApp()
  const { can } = useAuth()
  const devices = useResource<any>('/api/devices', [], 15000)
  const health = useResource<any>('/api/devices/health', [], 15000)
  const plcState = useResource<any>('/api/irrigation/status', [], 10000)

  const [kindFilter, setKindFilter] = useState('')
  const [query, setQuery] = useState('')
  const [showRegister, setShowRegister] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [credential, setCredential] = useState<any>(null)
  const [form, setForm] = useState({
    device_id: '', kind: 'node', label: '', field_id: '', zone_id: '',
    capabilities: 'moisture, temperature', config: '{}',
  })
  const [editForm, setEditForm] = useState({ label: '', field_id: '', zone_id: '', capabilities: '', config: '{}' })

  const items = devices.data?.items ?? []
  const filtered = useMemo(() => items.filter((device: any) =>
    (!kindFilter || device.kind === kindFilter)
    && (!query || `${device.device_id} ${device.label ?? ''}`.toLowerCase().includes(query.toLowerCase()))
  ), [items, kindFilter, query])

  const register = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const payload = {
        device_id: form.device_id.trim().toUpperCase(),
        kind: form.kind,
        label: form.label.trim(),
        field_id: form.field_id ? Number(form.field_id) : null,
        zone_id: form.zone_id ? Number(form.zone_id) : null,
        capabilities: form.capabilities.split(',').map((item) => item.trim()).filter(Boolean),
        config: parseObject(form.config, 'Device config'),
      }
      await api.post('/api/devices', payload)
      toast(`${payload.device_id} registered as AWAITING_CONFIGURATION.`, 'success')
      setShowRegister(false)
      setForm({ device_id: '', kind: 'node', label: '', field_id: '', zone_id: '', capabilities: 'moisture, temperature', config: '{}' })
      devices.reload(); health.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const openEdit = (device: any) => {
    setEditing(device)
    setEditForm({
      label: device.label ?? '',
      field_id: device.field_id ? String(device.field_id) : '',
      zone_id: device.zone_id ? String(device.zone_id) : '',
      capabilities: capabilitiesOf(device.capabilities).join(', '),
      config: JSON.stringify(device.config ?? {}, null, 2),
    })
  }

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault()
    if (!editing) return
    try {
      await api.patch(`/api/devices/${encodeURIComponent(editing.device_id)}`, {
        label: editForm.label,
        field_id: editForm.field_id ? Number(editForm.field_id) : null,
        zone_id: editForm.zone_id ? Number(editForm.zone_id) : null,
        capabilities: editForm.capabilities.split(',').map((item) => item.trim()).filter(Boolean),
        config: parseObject(editForm.config, 'Device config'),
      })
      toast('Device configuration saved.', 'success')
      setEditing(null); devices.reload(); health.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const issueCredential = async (device: any) => {
    try {
      const result = await api.post<{ api_key: string }>(`/api/devices/${encodeURIComponent(device.device_id)}/credentials`)
      setCredential({ ...result, device_id: device.device_id })
      toast('Device key issued. It will not be shown again.', 'success')
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const mqtt = status?.connections?.mqtt
  const modbus = status?.connections?.modbus
  const healthItems = health.data?.items ?? []
  const plc = plcState.data
  const faultFlags = Object.entries(plc?.fault_flags ?? {}).filter(([, value]) => Boolean(value)).map(([key]) => key)

  return (
    <div>
      <PageHeader title="Device & Network Management"
        visual="/images/lora-field-gateway.webp"
        subtitle="Register nodes, gateways, PLCs and meters; issue per-device credentials; inspect real adapter state. Unconfigured links are never shown as connected."
        actions={<><SourceTag source={status?.source} />{can('administrator') && <button className="btn-primary" onClick={() => setShowRegister(true)}>Register device</button>}</>} />

      <div className="grid-kpi">
        <KpiCard title="Registered devices" value={items.length} note={`${items.filter((d: any) => d.kind === 'node').length} field nodes`} icon={<Cpu className="h-4 w-4" />} />
        <KpiCard title="MQTT bridge" value={mqtt?.state ?? 'UNKNOWN'} note={mqtt?.host ? String(mqtt.host) : 'No broker configured'} tone={mqtt?.connected ? 'ok' : 'warn'} icon={<Radio className="h-4 w-4" />} />
        <KpiCard title="Modbus adapter" value={modbus?.state ?? 'UNKNOWN'} note={`${modbus?.mapped_registers ?? 0} mapped registers`} tone={String(modbus?.state).toUpperCase() === 'CONNECTED' ? 'ok' : 'warn'} icon={<Server className="h-4 w-4" />} />
        <KpiCard title="PLC final authority" value={plc?.plc_authority ? 'ENFORCED' : 'UNKNOWN'} note="Web app cannot bypass interlocks" tone={plc?.plc_authority ? 'ok' : 'warn'} icon={<ShieldCheck className="h-4 w-4" />} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <h2 className="section-title mb-3">Adapter diagnostics</h2>
          <ul className="space-y-3 text-sm">
            <li className="rounded-2xl bg-canvas p-3">
              <div className="flex items-center justify-between gap-2"><span className="font-semibold">MQTT</span><Badge value={mqtt?.state ?? 'UNKNOWN'} /></div>
              <p className="mt-1 text-xs text-muted">Host: {mqtt?.host ?? 'not configured'} · Messages received: {fmt.number(mqtt?.messages_received ?? 0, 0)}</p>
              {mqtt?.error && <p className="mt-1 text-xs text-error-strong">{String(mqtt.error)}</p>}
            </li>
            <li className="rounded-2xl bg-canvas p-3">
              <div className="flex items-center justify-between gap-2"><span className="font-semibold">Modbus TCP</span><Badge value={modbus?.state ?? 'UNKNOWN'} /></div>
              <p className="mt-1 text-xs text-muted">Host: {modbus?.host ?? 'not configured'} · Mapped registers: {fmt.number(modbus?.mapped_registers ?? 0, 0)}</p>
              {modbus?.error && <p className="mt-1 text-xs text-error-strong">{String(modbus.error)}</p>}
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted">Adapter credentials and broker addresses are environment configuration, not dashboard fields. Demo mode never counts as a physical connection.</p>
        </Card>

        <Card className="xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title">PLC state</h2>
            <div className="flex flex-wrap items-center gap-2"><Badge value={plc?.pump_state ?? 'UNKNOWN'} /><Badge value={plc?.phase_status ?? 'UNKNOWN'} /><SourceTag source={plc?.source} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Voltage', fmt.number(plc?.voltage, 0), 'V'], ['Current', fmt.number(plc?.current, 2), 'A'],
              ['Flow', fmt.number(plc?.flow_rate, 1), 'L/min'], ['Pressure', fmt.number(plc?.pressure, 2), 'bar'],
              ['Mode', String(plc?.mode ?? '—'), ''], ['Active zone', String(plc?.active_zone ?? '—'), ''],
              ['Inlet water', plc?.inlet_water ? 'YES' : 'NO', ''], ['Timer fallback', plc?.timer_fallback ? 'ACTIVE' : 'INACTIVE', ''],
            ].map(([label, value, unit]) => <div key={label} className="rounded-2xl bg-canvas p-3">
              <p className="label">{label}</p><p className="text-lg font-semibold tabular-nums">{value}<span className="ml-1 text-xs text-muted">{unit}</span></p>
            </div>)}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-line p-3 text-xs"><span className="font-semibold">Emergency stop</span><p className="mt-1"><Badge value={plc?.emergency_stop ? 'ACTIVE' : 'CLEAR'} /></p></div>
            <div className="rounded-2xl border border-line p-3 text-xs"><span className="font-semibold">Local manual switch</span><p className="mt-1"><Badge value={plc?.manual_switch_active ? 'ACTIVE' : 'CLEAR'} /></p></div>
            <div className="rounded-2xl border border-line p-3 text-xs"><span className="font-semibold">Active faults</span><p className="mt-1">{faultFlags.length ? faultFlags.join(', ') : 'None'}</p></div>
          </div>
          <p className="mt-3 text-xs text-on-tertiary-container">Low voltage, phase loss, overload, dry run, abnormal flow, emergency stop and local manual switch are enforced inside the PLC. The web application only requests a state change.</p>
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="section-title mb-2">PLC register map guidance</h2>
        <p className="text-sm text-muted">Addresses are deployment configuration, never hardcoded in the application. The Modbus adapter reads keys from <span className="mono">backend/hardware/plc_registers.example.json</span> and writes only the mapped command register.</p>
        <div className="mt-3 overflow-x-auto"><table className="table"><thead><tr><th>Key</th><th>Purpose</th><th>Example scale</th></tr></thead><tbody>
          {[
            ['command_register', 'Start (1) / stop (0) request written by the backend', 'raw integer'],
            ['voltage', 'Supply voltage read from the meter', '0.1 V per count'],
            ['phase_status', 'Phase health code', 'raw integer'],
            ['current', 'Pump current', '0.01 A per count'],
            ['inlet_water', 'Dry-run / inlet water permission', 'boolean register'],
            ['flow_rate', 'Flow meter', '0.1 L/min per count'],
            ['pressure', 'Line pressure', '0.01 bar per count'],
          ].map(([key, purpose, scale]) => <tr key={key}><td className="mono">{key}</td><td>{purpose}</td><td>{scale}</td></tr>)}
        </tbody></table></div>
        <p className="mt-3 text-xs text-muted">Copy the example file into your deployment, edit addresses to match the panel, and set <span className="mono">PLC_REGISTER_MAP</span>. A missing map leaves the adapter AWAITING_CONFIGURATION; no values are invented.</p>
      </Card>

      <ResourceView state={devices}>{(data) => <Card className="mt-4">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Field label="Kind"><select className="input w-44" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
            <option value="">All device kinds</option>{KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
          </select></Field>
          <Field label="Search"><input className="input w-64" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ID or label" /></Field>
          <p className="ml-auto text-xs text-muted">{filtered.length} of {data.items.length} devices shown</p>
        </div>
        <SimpleTable columns={[
          { key: 'device_id', label: 'Device', render: (r) => <span className="mono font-semibold">{r.device_id}</span> },
          { key: 'kind', label: 'Kind', render: (r) => <span className="capitalize">{r.kind}</span> },
          { key: 'label', label: 'Label' },
          { key: 'field_id', label: 'Field', render: (r) => r.field_id ? `Field ${r.field_id}` : '—' },
          { key: 'capabilities', label: 'Capabilities', render: (r) => capabilitiesOf(r.capabilities).join(', ') || '—' },
          { key: 'computed_status', label: 'Status', render: (r) => <Badge value={r.computed_status ?? r.status} /> },
          { key: 'last_seen', label: 'Last seen', render: (r) => timeAgo(r.last_seen) },
          { key: 'actions', label: 'Actions', render: (r) => <div className="flex flex-wrap gap-1.5">
            {can('technical_operator') && <button className="btn-outline px-2 py-1 text-xs" onClick={() => openEdit(r)}>Edit</button>}
            {can('administrator') && <button className="btn-outline px-2 py-1 text-xs" onClick={() => issueCredential(r)}><KeyRound className="h-3 w-3" /> Key</button>}
          </div> },
        ]} rows={filtered} empty="No devices match this filter." />
      </Card>}</ResourceView>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <ResourceView state={health}>{(data) => <Card>
          <h2 className="section-title mb-3">Health &amp; radio diagnostics</h2>
          <SimpleTable columns={[
            { key: 'device_id', label: 'Device', render: (r) => <span className="mono">{r.device_id}</span> },
            { key: 'computed_status', label: 'Status', render: (r) => <Badge value={r.computed_status} /> },
            { key: 'last_seen', label: 'Last seen', render: (r) => timeAgo(r.last_seen) },
            { key: 'battery_voltage', label: 'Battery', render: (r) => fmt.number(r.battery_voltage, 2) },
            { key: 'rssi', label: 'RSSI', render: (r) => fmt.number(r.rssi, 0) },
          ]} rows={data.items} empty="No device health records." />
        </Card>}</ResourceView>
        <Card>
          <h2 className="section-title mb-3">Credential policy</h2>
          <ul className="space-y-2 text-sm text-muted">
            <li>Each device can have one per-device API key. Issuing a new key replaces the previous hash.</li>
            <li>The key is displayed once and stored only as a salted hash in the database.</li>
            <li>Telemetry from a registered device with an issued key must include <span className="mono">X-Device-Key</span>.</li>
            <li>A device key does not grant dashboard access and cannot issue irrigation commands.</li>
          </ul>
          <div className="mt-4 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-xs text-on-tertiary-container">Demo devices are labelled DEMO when demo mode is enabled. Registration creates an AWAITING_CONFIGURATION record; it does not prove a physical device exists.</div>
          {healthItems.length === 0 && <div className="mt-3"><EmptyState title="No health data" message="Register devices or enable demo mode." /></div>}
        </Card>
      </div>

      <Modal open={showRegister} title="Register a device" onClose={() => setShowRegister(false)}>
        <form className="space-y-3" onSubmit={register}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Device ID"><input className="input mono" required value={form.device_id} onChange={(e) => setForm({ ...form, device_id: e.target.value.toUpperCase() })} placeholder="NODE-004" /></Field>
            <Field label="Kind"><select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}</select></Field>
          </div>
          <Field label="Label"><input className="input" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Orchard soil pole" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Field"><input className="input" type="number" min="1" value={form.field_id} onChange={(e) => setForm({ ...form, field_id: e.target.value })} placeholder="optional" /></Field>
            <Field label="Zone"><input className="input" type="number" min="1" value={form.zone_id} onChange={(e) => setForm({ ...form, zone_id: e.target.value })} placeholder="optional" /></Field>
          </div>
          <Field label="Capabilities" hint="Comma-separated capability names"><input className="input" value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} /></Field>
          <Field label="Adapter config" hint="JSON object; broker/register addresses belong in server environment"><textarea className="input min-h-24 mono" value={form.config} onChange={(e) => setForm({ ...form, config: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setShowRegister(false)}>Cancel</button><button className="btn-primary" type="submit">Register device</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} title={`Edit ${editing?.device_id ?? 'device'}`} onClose={() => setEditing(null)}>
        <form className="space-y-3" onSubmit={saveEdit}>
          <Field label="Label"><input className="input" required value={editForm.label} onChange={(e) => setEditForm({ ...editForm, label: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Field"><input className="input" type="number" min="1" value={editForm.field_id} onChange={(e) => setEditForm({ ...editForm, field_id: e.target.value })} /></Field>
            <Field label="Zone"><input className="input" type="number" min="1" value={editForm.zone_id} onChange={(e) => setEditForm({ ...editForm, zone_id: e.target.value })} /></Field>
          </div>
          <Field label="Capabilities"><input className="input" value={editForm.capabilities} onChange={(e) => setEditForm({ ...editForm, capabilities: e.target.value })} /></Field>
          <Field label="Adapter config"><textarea className="input min-h-28 mono" value={editForm.config} onChange={(e) => setEditForm({ ...editForm, config: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" type="submit">Save configuration</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(credential)} title="Device key — shown once" onClose={() => setCredential(null)}>
        {credential && <div className="space-y-3">
          <p className="text-sm text-muted">Store this key in <span className="mono">{credential.device_id}</span> firmware now. The server keeps only a hash and cannot show it again.</p>
          <code className="block break-all rounded-2xl border border-line bg-canvas p-3 text-sm">{credential.api_key}</code>
          <p className="text-xs text-on-tertiary-container">Send it as the <span className="mono">X-Device-Key</span> header with telemetry ingestion requests.</p>
          <div className="flex justify-end"><button className="btn-primary" onClick={() => setCredential(null)}>I have saved the key</button></div>
        </div>}
      </Modal>
    </div>
  )
}
