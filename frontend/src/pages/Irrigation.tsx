import { useState, type FocusEvent, type FormEvent } from 'react'
import { AlertOctagon, Droplets, Power, RefreshCw, ShieldCheck, Timer } from 'lucide-react'
import { Badge, Card, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, toNumber } from '../lib/utils'

const INITIAL_ZONE_FORM = { field_id: '1', name: '', valve_ref: '', crop: '', moisture_threshold: '30', target_moisture: '45' }

export function Irrigation() {
  const { toast, status, refresh } = useApp()
  const { can, user } = useAuth()
  const canCommand = user?.role !== 'farmer'
  const state = useResource<any>('/api/irrigation/status', [], 10000)
  const zones = useResource<any>('/api/irrigation/zones', [], 15000)
  const recommendations = useResource<any>('/api/irrigation/recommendations', [], 10000)
  const history = useResource<any>('/api/irrigation/history?days=14', [], 15000)
  const faults = useResource<any>('/api/irrigation/faults', [], 15000)
  const [command, setCommand] = useState<{ zone_id: number; action: 'start' | 'stop' } | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [sending, setSending] = useState(false)
  const [duration, setDuration] = useState(30)
  const [zoneForm, setZoneForm] = useState({ ...INITIAL_ZONE_FORM })
  const [showZone, setShowZone] = useState(false)

  const sendCommand = async () => {
    if (!command) return
    if (sending) return
    setSending(true)
    try {
      const result = await api.post('/api/irrigation/command', {
        zone_id: command.zone_id, action: command.action,
        mode: 'manual', requested_duration_min: duration, confirmation,
        reason: 'Operator command from dashboard',
      })
      toast(`${command.action === 'start' ? 'Start' : 'Stop'} request processed: ${result.delivery.transport}`, result.delivery.transport === 'demo_only' ? 'info' : 'success')
      setCommand(null); setConfirmation(''); state.reload(); history.reload(); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
    finally { setSending(false) }
  }

  const createZone = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/irrigation/zones', {
        ...zoneForm,
        field_id: toNumber(zoneForm.field_id, 1),
        moisture_threshold: toNumber(zoneForm.moisture_threshold),
        target_moisture: toNumber(zoneForm.target_moisture),
        max_duration_min: 60, cooldown_min: 120, priority: 1, schedule: {}, enabled: true,
      })
      toast('Irrigation zone configured.', 'success'); zones.reload(); recommendations.reload(); setZoneForm({ ...INITIAL_ZONE_FORM }); setShowZone(false)
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const injectFault = async (code: string) => {
    try {
      await api.post('/api/irrigation/demo/fault', { code })
      toast(`Demo fault ${code} ${code === 'clear' ? 'cleared' : 'injected'}.`, 'info')
      state.reload(); faults.reload(); recommendations.reload(); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const updateZone = async (zone: any, patch: Record<string, unknown>): Promise<boolean> => {
    try {
      await api.patch(`/api/irrigation/zones/${zone.id}`, patch)
      toast(`${zone.name} configuration updated.`, 'success'); zones.reload(); recommendations.reload()
      return true
    } catch (error) { toast((error as Error).message, 'error'); return false }
  }

  const handleZoneBlur = async (
    event: FocusEvent<HTMLInputElement>, zone: any,
    key: 'moisture_threshold' | 'target_moisture' | 'max_duration_min',
    min: number, max: number,
  ) => {
    const input = event.currentTarget
    const raw = input.value.trim()
    const current = Number(zone[key] ?? 0)
    const next = Number(raw)
    if (!raw || !Number.isFinite(next) || next < min || next > max || next === current) {
      input.value = String(current)
      return
    }
    const ok = await updateZone(zone, { [key]: next })
    if (!ok) input.value = String(current)
  }

  return (
    <div>
      <PageHeader title="Smart Irrigation & Pump Control" visual="/images/solar-pump-house.webp" subtitle="Rules propose irrigation; the pump-house PLC remains the final safety authority. Remote commands never bypass interlocks."
        actions={<><SourceTag source={status?.source} /><button className="btn-outline" onClick={() => { state.reload(); recommendations.reload(); history.reload() }}><RefreshCw className="h-4 w-4" /> Refresh</button></>} />

      <ResourceView state={state}>{(plc) => <>
        <div className="grid-kpi">
          <Card className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase text-muted">Pump</p><p className="mt-1 text-2xl font-semibold">{plc.pump_state}</p><p className="text-xs text-muted">Active zone: {plc.active_zone ?? 'none'}</p></div><Power className="h-6 w-6 text-leaf" /></Card>
          <Card><p className="text-xs font-semibold uppercase text-muted">Operating mode</p><p className="mt-1 text-xl font-semibold">{plc.mode}</p><p className="text-xs text-muted">Timer fallback: <Badge value={plc.timer_fallback ? 'WARNING' : 'OK'} /> </p></Card>
          <Card><p className="text-xs font-semibold uppercase text-muted">Power</p><p className="mt-1 text-2xl font-semibold">{fmt.number(plc.voltage, 0)} V</p><p className="text-xs text-muted">Phases {plc.phase_status ?? '—'} · current {fmt.number(plc.current, 2)} A</p></Card>
          <Card><p className="text-xs font-semibold uppercase text-muted">Water line</p><p className="mt-1 text-2xl font-semibold">{fmt.number(plc.flow_rate)} <span className="text-sm text-muted">L/min</span></p><p className="text-xs text-muted">Inlet {plc.inlet_water ? 'available' : 'unavailable'} · {fmt.number(plc.pressure, 2)} bar</p></Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <h2 className="section-title mb-3">Safety &amp; current state</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(plc.fault_flags ?? {}).map(([key, value]) => <div key={key} className="flex items-center justify-between rounded-2xl bg-canvas p-3 text-sm">
                <span className="capitalize">{key.replace(/_/g, ' ')}</span><Badge value={value ? 'CRITICAL' : 'OK'} />
              </div>)}
              <div className="flex items-center justify-between rounded-2xl bg-canvas p-3 text-sm"><span>Emergency stop</span><Badge value={plc.emergency_stop ? 'CRITICAL' : 'OK'} /></div>
              <div className="flex items-center justify-between rounded-2xl bg-canvas p-3 text-sm"><span>Manual switch</span><Badge value={plc.manual_switch_active ? 'WARNING' : 'OK'} /></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="badge-ok"><ShieldCheck className="h-3.5 w-3.5" /> PLC authority retained</span>
              <span className="badge-neutral">Manual switch &amp; E-stop override remote commands</span>
              <span className="badge-neutral">Gateway MQTT: {plc.connections?.mqtt?.state}</span>
              <span className="badge-neutral">PLC Modbus: {plc.connections?.modbus?.state}</span>
              {plc.timer_fallback && <span className="badge-warn"><Timer className="h-3.5 w-3.5" /> Local timer fallback active</span>}
            </div>
          </Card>
          {canCommand && <Card>
            <h2 className="section-title mb-3">Fault injection (demo only)</h2>
            <p className="mb-3 text-xs text-muted">Inject simulated faults to verify that irrigation is blocked and alerts are raised. This does not touch real hardware.</p>
            {!can('administrator') && <p className="mb-3 text-xs text-on-tertiary-container">Demo fault injection is administrator-only.</p>}
            <div className="flex flex-wrap gap-2">
              {['low_voltage', 'phase_loss', 'overload', 'dry_run', 'clear'].map((code) => <button key={code} disabled={!status?.demo_mode || !can('administrator')} className={code === 'clear' ? 'btn-outline' : 'btn-danger'} onClick={() => injectFault(code)}>{code === 'clear' ? 'Clear faults' : code.replace('_', ' ')}</button>)}
            </div>
          </Card>}
        </div>
      </>}</ResourceView>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="section-title">Irrigation zones &amp; rules</h2>{canCommand && can('administrator') && <button className="btn-primary py-1.5" onClick={() => setShowZone(true)}>Configure zone</button>}</div>
          {!canCommand && <p className="mb-3 text-xs text-muted">Irrigation requests are submitted by an operator. The PLC retains final safety authority.</p>}
          <ResourceView state={zones}>{(result) => <div className="space-y-3">
            {result.items.map((zone: any) => {
              const rec = recommendations.data?.items?.find((item: any) => item.zone.id === zone.id)?.decision
              return <div key={zone.id} className="rounded-2xl border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-semibold">{zone.name} <span className="text-xs font-normal text-muted">· {zone.crop || 'crop not set'}</span></p><p className="text-xs text-muted">Valve {zone.valve_ref || 'unmapped'} · priority {zone.priority}</p></div>
                  <div className="flex gap-2"><Badge value={zone.enabled ? 'ONLINE' : 'OFFLINE'} /></div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {canCommand ? <>
                    <label className="text-xs"><span className="label">Start below %</span><input className="input" type="number" min="0" max="100" defaultValue={zone.moisture_threshold} onBlur={(e) => handleZoneBlur(e, zone, 'moisture_threshold', 0, 100)} /></label>
                    <label className="text-xs"><span className="label">Target %</span><input className="input" type="number" min="0" max="100" defaultValue={zone.target_moisture} onBlur={(e) => handleZoneBlur(e, zone, 'target_moisture', 0, 100)} /></label>
                    <label className="text-xs"><span className="label">Max minutes</span><input className="input" type="number" min="1" max="720" defaultValue={zone.max_duration_min} onBlur={(e) => handleZoneBlur(e, zone, 'max_duration_min', 1, 720)} /></label>
                  </> : <>
                    <div className="text-xs"><span className="label">Start below %</span><p className="mt-1 rounded-2xl bg-canvas p-2 text-sm text-ink">{zone.moisture_threshold}%</p></div>
                    <div className="text-xs"><span className="label">Target %</span><p className="mt-1 rounded-2xl bg-canvas p-2 text-sm text-ink">{zone.target_moisture}%</p></div>
                    <div className="text-xs"><span className="label">Max minutes</span><p className="mt-1 rounded-2xl bg-canvas p-2 text-sm text-ink">{zone.max_duration_min}</p></div>
                  </>}
                </div>
                <p className="mt-2 text-xs text-muted">Cooldown {zone.cooldown_min} min · {rec ? rec.reason : 'Evaluating…'}</p>
                <div className="mt-3 flex gap-2">
                  {canCommand && can('technical_operator') ? <>
                    <button className="btn-primary py-1.5" onClick={() => { setCommand({ zone_id: zone.id, action: 'start' }); setConfirmation('') }}><Droplets className="h-4 w-4" /> Request start</button>
                    <button className="btn-outline py-1.5" onClick={() => { setCommand({ zone_id: zone.id, action: 'stop' }); setConfirmation('') }}>Stop</button>
                  </> : <p className="text-xs text-muted">Pump commands require technical operator access.</p>}
                </div>
              </div>
            })}
          </div>}</ResourceView>
        </Card>

        <Card>
          <h2 className="section-title mb-3">Cycle log</h2>
          <ResourceView state={history}>{(result) => <SimpleTable
            columns={[
              { key: 'started_at', label: 'Started', render: (r) => fmt.date(r.started_at) },
              { key: 'zone_id', label: 'Zone', render: (r) => `Zone ${r.zone_id}` },
              { key: 'litres', label: 'Litres', render: (r) => fmt.number(r.litres) },
              { key: 'kwh', label: 'kWh', render: (r) => fmt.number(r.kwh, 3) },
              { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
              { key: 'source', label: 'Source', render: (r) => <SourceTag source={r.source} /> },
            ]} rows={result.items} empty="No irrigation cycles recorded." />}</ResourceView>
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="section-title mb-3">Fault &amp; restart history</h2>
        <ResourceView state={faults}>{(result) => <SimpleTable
          columns={[
            { key: 'created_at', label: 'Time', render: (r) => fmt.date(r.created_at) },
            { key: 'code', label: 'Fault' },
            { key: 'severity', label: 'Severity', render: (r) => <Badge value={r.severity} /> },
            { key: 'message', label: 'Detail' },
            { key: 'cleared_at', label: 'Cleared', render: (r) => r.cleared_at ? fmt.date(r.cleared_at) : 'Open' },
          ]} rows={result.items} empty="No PLC faults recorded." />}</ResourceView>
      </Card>

      <Modal open={canCommand && Boolean(command)} title={`Confirm ${command?.action} command`} onClose={() => setCommand(null)}>
        <div className="space-y-3">
          <p className="flex items-start gap-2 rounded-2xl bg-tertiary-container p-3 text-sm text-on-tertiary-container"><AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" /> The PLC independently validates safety. A start request can still be refused by the PLC.</p>
          <Field label={`Requested duration: ${duration} min`}><input className="input" type="range" min="1" max="120" value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></Field>
          <Field label="Type CONFIRM to proceed"><input className="input" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="CONFIRM" /></Field>
          <div className="flex justify-end gap-2"><button className="btn-outline" disabled={sending} onClick={() => setCommand(null)}>Cancel</button><button className="btn-primary" disabled={sending || confirmation !== 'CONFIRM'} onClick={sendCommand}>{sending ? 'Sending…' : 'Send request'}</button></div>
        </div>
      </Modal>

      <Modal open={canCommand && can('administrator') && showZone} title="Configure irrigation zone" onClose={() => setShowZone(false)}>
        <form className="space-y-3" onSubmit={createZone}>
          <Field label="Field"><input className="input" type="number" min="1" required value={zoneForm.field_id} onChange={(e) => setZoneForm({ ...zoneForm, field_id: e.target.value })} /></Field>
          <Field label="Zone name"><input className="input" required value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="Zone D" /></Field>
          <Field label="Valve reference"><input className="input" value={zoneForm.valve_ref} onChange={(e) => setZoneForm({ ...zoneForm, valve_ref: e.target.value })} placeholder="V-D" /></Field>
          <Field label="Crop"><input className="input" value={zoneForm.crop} onChange={(e) => setZoneForm({ ...zoneForm, crop: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start below %"><input className="input" type="number" min="0" max="100" required value={zoneForm.moisture_threshold} onChange={(e) => setZoneForm({ ...zoneForm, moisture_threshold: e.target.value })} /></Field>
            <Field label="Target %"><input className="input" type="number" min="0" max="100" required value={zoneForm.target_moisture} onChange={(e) => setZoneForm({ ...zoneForm, target_moisture: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setShowZone(false)}>Cancel</button><button className="btn-primary" type="submit">Save zone</button></div>
        </form>
      </Modal>
    </div>
  )
}
