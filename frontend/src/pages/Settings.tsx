import { useEffect, useState, type FormEvent } from 'react'
import { Database, KeyRound, Lock, Server, ShieldCheck, Target } from 'lucide-react'
import { Badge, Card, Field, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt, toNumber } from '../lib/utils'

const EMPTY_FARM = { name: '', location: '', district: '', cluster: '', area_ha: '0' }
const EMPTY_FIELD = {
  farm_id: '', code: '', name: '', area_ha: '0', soil_type: '',
  latitude: '', longitude: '', notes: '',
}

export function Settings() {
  const { toast, status, farms, fields, refresh } = useApp()
  const { user, can } = useAuth()
  const isAdmin = can('administrator')
  const settings = useResource<any>(isAdmin ? '/api/settings' : null)
  const comparison = useResource<any>('/api/analytics/irrigation/comparison', [], 15000)

  const [farmForm, setFarmForm] = useState(EMPTY_FARM)
  const [fieldForm, setFieldForm] = useState(EMPTY_FIELD)
  const [disease, setDisease] = useState({ temperature_min: '8', temperature_max: '26', humidity_min: '85', leaf_wetness_hours: '6', crop: 'apple' })
  const [jeevamrit, setJeevamrit] = useState({ co2_ready_ppm: '1200', minimum_days: '5' })
  const [water, setWater] = useState({ target_saving_pct: '20', basis: 'measured litres vs timer at same moisture band' })
  const [baseline, setBaseline] = useState({ litres: '', note: '', basis: 'timer bed at same moisture band' })
  const [password, setPassword] = useState({ current_password: '', new_password: '' })

  useEffect(() => {
    if (!fieldForm.farm_id && farms.length) setFieldForm((form) => ({ ...form, farm_id: String(farms[0].id) }))
  }, [farms, fieldForm.farm_id])

  useEffect(() => {
    const items = settings.data?.items
    if (!items) return
    if (items.disease_rules) setDisease({
      temperature_min: String(items.disease_rules.temperature_min ?? 8),
      temperature_max: String(items.disease_rules.temperature_max ?? 26),
      humidity_min: String(items.disease_rules.humidity_min ?? 85),
      leaf_wetness_hours: String(items.disease_rules.leaf_wetness_hours ?? 6),
      crop: String(items.disease_rules.crop ?? 'apple'),
    })
    if (items.jeevamrit_rules) setJeevamrit({
      co2_ready_ppm: String(items.jeevamrit_rules.co2_ready_ppm ?? 1200),
      minimum_days: String(items.jeevamrit_rules.minimum_days ?? 5),
    })
    if (items.water_target) setWater({
      target_saving_pct: String(items.water_target.target_saving_pct ?? 20),
      basis: String(items.water_target.basis ?? 'measured litres vs timer at same moisture band'),
    })
    if (items.timer_baseline) setBaseline({
      litres: String(items.timer_baseline.litres ?? ''),
      note: String(items.timer_baseline.note ?? ''),
      basis: String(items.timer_baseline.basis ?? 'timer bed at same moisture band'),
    })
  }, [settings.data])

  const saveSetting = async (key: string, value: Record<string, unknown>, message: string) => {
    try {
      await api.put(`/api/settings/${key}`, { value })
      toast(message, 'success')
      settings.reload(); comparison.reload(); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const addFarm = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/farms', { ...farmForm, area_ha: toNumber(farmForm.area_ha) })
      toast('Farm registered.', 'success'); setFarmForm(EMPTY_FARM); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const addField = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/api/fields', {
        farm_id: toNumber(fieldForm.farm_id, 1), code: fieldForm.code.trim().toUpperCase(),
        name: fieldForm.name.trim(), area_ha: toNumber(fieldForm.area_ha),
        soil_type: fieldForm.soil_type || null,
        latitude: fieldForm.latitude ? Number(fieldForm.latitude) : null,
        longitude: fieldForm.longitude ? Number(fieldForm.longitude) : null,
        notes: fieldForm.notes,
      })
      toast('Field registered.', 'success')
      setFieldForm({ ...EMPTY_FIELD, farm_id: fieldForm.farm_id }); refresh()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const changePassword = async (event: FormEvent) => {
    event.preventDefault()
    if (password.new_password.length < 12) { toast('New password must be at least 12 characters.', 'error'); return }
    try {
      await api.post('/api/auth/password', password)
      toast('Password changed. Keep the new credentials secure.', 'success')
      setPassword({ current_password: '', new_password: '' })
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="System Settings & Governance"
        subtitle="Persistent configuration, farm identity, explainable rule thresholds and security. Administrative changes are audited by the backend."
        actions={<><SourceTag source={status?.source} /><Badge value={user?.role ?? 'unknown'} /></>} />

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="section-title">Farms &amp; fields</h2><Badge value={`${farms.length} farms · ${fields.length} fields`} /></div>
          {isAdmin ? <div className="space-y-5">
            <form className="space-y-3" onSubmit={addFarm}>
              <p className="text-sm font-semibold text-deep">Register a farm</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Farm name"><input className="input" required value={farmForm.name} onChange={(e) => setFarmForm({ ...farmForm, name: e.target.value })} /></Field>
                <Field label="Location"><input className="input" value={farmForm.location} onChange={(e) => setFarmForm({ ...farmForm, location: e.target.value })} /></Field>
                <Field label="District"><input className="input" value={farmForm.district} onChange={(e) => setFarmForm({ ...farmForm, district: e.target.value })} /></Field>
                <Field label="Cluster"><input className="input" value={farmForm.cluster} onChange={(e) => setFarmForm({ ...farmForm, cluster: e.target.value })} /></Field>
                <Field label="Area (ha)"><input className="input" type="number" min="0" step="any" value={farmForm.area_ha} onChange={(e) => setFarmForm({ ...farmForm, area_ha: e.target.value })} /></Field>
              </div>
              <button className="btn-outline" type="submit">Add farm</button>
            </form>
            <form className="space-y-3 border-t border-line pt-4" onSubmit={addField}>
              <p className="text-sm font-semibold text-deep">Register a field</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Farm"><select className="input" value={fieldForm.farm_id} onChange={(e) => setFieldForm({ ...fieldForm, farm_id: e.target.value })}>
                  {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
                </select></Field>
                <Field label="Field code"><input className="input" required value={fieldForm.code} onChange={(e) => setFieldForm({ ...fieldForm, code: e.target.value.toUpperCase() })} placeholder="FIELD-004" /></Field>
                <Field label="Field name"><input className="input" required value={fieldForm.name} onChange={(e) => setFieldForm({ ...fieldForm, name: e.target.value })} /></Field>
                <Field label="Area (ha)"><input className="input" type="number" min="0" step="any" value={fieldForm.area_ha} onChange={(e) => setFieldForm({ ...fieldForm, area_ha: e.target.value })} /></Field>
                <Field label="Soil type"><input className="input" value={fieldForm.soil_type} onChange={(e) => setFieldForm({ ...fieldForm, soil_type: e.target.value })} /></Field>
                <Field label="Latitude"><input className="input" type="number" step="any" value={fieldForm.latitude} onChange={(e) => setFieldForm({ ...fieldForm, latitude: e.target.value })} /></Field>
                <Field label="Longitude"><input className="input" type="number" step="any" value={fieldForm.longitude} onChange={(e) => setFieldForm({ ...fieldForm, longitude: e.target.value })} /></Field>
                <Field label="Notes"><input className="input" value={fieldForm.notes} onChange={(e) => setFieldForm({ ...fieldForm, notes: e.target.value })} /></Field>
              </div>
              <button className="btn-outline" type="submit">Add field</button>
            </form>
          </div> : <p className="flex items-center gap-2 text-sm text-muted"><Lock className="h-4 w-4" /> Farm and field registration is administrator-only.</p>}
          <div className="mt-4 border-t border-line pt-3">
            <SimpleTable columns={[
              { key: 'code', label: 'Code' }, { key: 'name', label: 'Field' },
              { key: 'area_ha', label: 'ha', render: (r) => fmt.number(r.area_ha, 2) },
              { key: 'soil_type', label: 'Soil' },
            ]} rows={fields} empty="No fields registered." />
          </div>
        </Card>

        <Card>
          <h2 className="section-title mb-3">Account security</h2>
          <p className="mb-3 text-sm text-muted">Signed in as <strong>{user?.email}</strong> with role <strong>{user?.role?.replace('_', ' ')}</strong>. Passwords are stored as salted hashes.</p>
          <form className="space-y-3" onSubmit={changePassword}>
            <Field label="Current password"><input className="input" type="password" required minLength={1} value={password.current_password} onChange={(e) => setPassword({ ...password, current_password: e.target.value })} autoComplete="current-password" /></Field>
            <Field label="New password" hint="At least 12 characters"><input className="input" type="password" required minLength={12} value={password.new_password} onChange={(e) => setPassword({ ...password, new_password: e.target.value })} autoComplete="new-password" /></Field>
            <button className="btn-outline" type="submit"><KeyRound className="h-4 w-4" /> Change password</button>
          </form>
          <div className="mt-4 rounded-2xl border border-line bg-canvas p-3 text-xs text-muted">
            <p className="font-semibold text-deep">Session policy</p>
            <p className="mt-1">Bearer tokens expire. Device keys are separate from user sessions. Rate limiting and scheduled database backups are available; use a shared rate-limit store and verify restore procedures before public exposure.</p>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">Integration &amp; data status</h2>
          <SourceTag source={status?.source} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Database', status?.database ?? 'unknown', <Database className="h-4 w-4" />],
            ['Telemetry schema', status?.telemetry_schema ?? '—', <Server className="h-4 w-4" />],
            ['WebSocket', String(status && 'connections' in status ? 'AVAILABLE' : 'UNKNOWN'), <Server className="h-4 w-4" />],
            ['Demo mode', status?.demo_mode ? 'ENABLED' : 'DISABLED', <ShieldCheck className="h-4 w-4" />],
          ].map(([label, value, icon]) => <div key={String(label)} className="rounded-2xl bg-canvas p-3">
            <div className="flex items-center justify-between"><p className="label">{label}</p><span className="text-leaf">{icon}</span></div>
            <p className="mono font-semibold">{String(value)}</p>
          </div>)}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(status?.connections ?? {}).map(([name, adapter]) => <div key={name} className="flex items-center justify-between gap-2 rounded-2xl border border-line p-3 text-sm">
            <span className="font-semibold capitalize">{name}</span><Badge value={adapter.state} />
          </div>)}
          {Object.keys(status?.connections ?? {}).length === 0 && <p className="text-sm text-muted">No adapter diagnostics available.</p>}
        </div>
        <p className="mt-3 text-xs text-muted">Uploaded images are stored in the backend local upload directory, with scripted backups available. Object storage and SMS/push/email delivery workers are not wired; treat them as deployment prerequisites.</p>
      </Card>

      {isAdmin ? <ResourceView state={settings}>{(data) => <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div><h2 className="section-title">Weather disease-risk rules</h2><p className="text-xs text-muted">Rule-based risk only. It is not image-confirmed disease detection.</p></div>
            <Badge value={data.items.disease_rules ? 'CONFIGURED' : 'DEFAULT'} />
          </div>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            saveSetting('disease_rules', {
              temperature_min: toNumber(disease.temperature_min), temperature_max: toNumber(disease.temperature_max),
              humidity_min: toNumber(disease.humidity_min), leaf_wetness_hours: toNumber(disease.leaf_wetness_hours),
              crop: disease.crop || 'apple', experiment: false,
            }, 'Disease-risk rules saved.')
          }}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Min temperature °C"><input className="input" type="number" step="any" value={disease.temperature_min} onChange={(e) => setDisease({ ...disease, temperature_min: e.target.value })} /></Field>
              <Field label="Max temperature °C"><input className="input" type="number" step="any" value={disease.temperature_max} onChange={(e) => setDisease({ ...disease, temperature_max: e.target.value })} /></Field>
              <Field label="Humidity ≥ %"><input className="input" type="number" step="any" value={disease.humidity_min} onChange={(e) => setDisease({ ...disease, humidity_min: e.target.value })} /></Field>
              <Field label="Leaf wetness ≥ hours"><input className="input" type="number" step="any" value={disease.leaf_wetness_hours} onChange={(e) => setDisease({ ...disease, leaf_wetness_hours: e.target.value })} /></Field>
            </div>
            <Field label="Crop rule"><input className="input" value={disease.crop} onChange={(e) => setDisease({ ...disease, crop: e.target.value })} /></Field>
            <button className="btn-outline" type="submit">Save risk rules</button>
          </form>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-canvas p-3 text-xs">{JSON.stringify(data.items.disease_rules ?? {}, null, 2)}</pre>
        </Card>

        <Card>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div><h2 className="section-title">Jeevamrit readiness rule</h2><p className="text-xs text-muted">Experimental and unvalidated. This threshold is a configurable indicator, not a laboratory result.</p></div>
            <span className="badge-warn">EXPERIMENTAL</span>
          </div>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            saveSetting('jeevamrit_rules', {
              co2_ready_ppm: toNumber(jeevamrit.co2_ready_ppm), minimum_days: toNumber(jeevamrit.minimum_days, 5),
              experimental: true, validated: false,
            }, 'Experimental Jeevamrit rule saved.')
          }}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="CO₂ ready threshold (ppm)"><input className="input" type="number" min="0" step="any" value={jeevamrit.co2_ready_ppm} onChange={(e) => setJeevamrit({ ...jeevamrit, co2_ready_ppm: e.target.value })} /></Field>
              <Field label="Minimum fermentation days"><input className="input" type="number" min="0" value={jeevamrit.minimum_days} onChange={(e) => setJeevamrit({ ...jeevamrit, minimum_days: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-on-tertiary-container">The platform will continue to mark this rule experimental and unvalidated, regardless of threshold changes.</p>
            <button className="btn-outline" type="submit">Save experimental rule</button>
          </form>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-canvas p-3 text-xs">{JSON.stringify(data.items.jeevamrit_rules ?? {}, null, 2)}</pre>
        </Card>

        <Card>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div><h2 className="section-title">Water-saving target</h2><p className="text-xs text-muted">A target only. It is never reported as achieved without a measured timer baseline.</p></div>
            <Target className="h-5 w-5 text-amber" aria-hidden />
          </div>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            saveSetting('water_target', {
              target_saving_pct: toNumber(water.target_saving_pct), status: 'PROJECT_TARGET', basis: water.basis,
            }, 'Water target saved as PROJECT_TARGET.')
          }}>
            <Field label="Target reduction %"><input className="input" type="number" min="0" max="100" step="any" value={water.target_saving_pct} onChange={(e) => setWater({ ...water, target_saving_pct: e.target.value })} /></Field>
            <Field label="Basis"><textarea className="input min-h-20" value={water.basis} onChange={(e) => setWater({ ...water, basis: e.target.value })} /></Field>
            <button className="btn-outline" type="submit">Save target</button>
          </form>
          <p className="mt-3 text-xs text-muted">Comparison status: <Badge value={comparison.data?.status ?? 'NO_VALID_BASELINE'} />. Measured saving: {comparison.data?.measured_saving_pct ?? 'not available'}%.</p>
        </Card>

        <Card>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div><h2 className="section-title">Measured timer baseline</h2><p className="text-xs text-muted">Enter litres measured from a timer-controlled comparison bed at the same moisture band.</p></div>
            <Badge value={comparison.data?.status ?? 'NO_VALID_BASELINE'} />
          </div>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            saveSetting('timer_baseline', {
              litres: toNumber(baseline.litres), note: baseline.note, basis: baseline.basis,
              recorded_at: new Date().toISOString(),
            }, 'Measured timer baseline saved.')
          }}>
            <Field label="Measured timer-bed litres" hint="A measured value, not an assumed saving"><input className="input" type="number" min="0.1" step="any" required value={baseline.litres} onChange={(e) => setBaseline({ ...baseline, litres: e.target.value })} /></Field>
            <Field label="Comparison basis"><input className="input" value={baseline.basis} onChange={(e) => setBaseline({ ...baseline, basis: e.target.value })} /></Field>
            <Field label="Measurement note"><textarea className="input min-h-20" value={baseline.note} onChange={(e) => setBaseline({ ...baseline, note: e.target.value })} placeholder="Dates, bed size, meter ID, observer…" /></Field>
            <button className="btn-outline" type="submit">Save measured baseline</button>
          </form>
          <div className="mt-3 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-xs text-on-tertiary-container">Saving a baseline allows a measured comparison to be shown. It still does not prove equal plant health; that requires operator records.</div>
        </Card>

        <Card className="xl:col-span-2">
          <h2 className="section-title mb-3">Stored setting keys</h2>
          <SimpleTable columns={[
            { key: 'key', label: 'Key', render: (r) => <span className="mono">{r.key}</span> },
            { key: 'value', label: 'Value', render: (r) => <pre className="max-h-32 overflow-auto text-xs">{JSON.stringify(r.value, null, 2)}</pre> },
          ]} rows={Object.entries(data.items).map(([key, value]) => ({ key, value }))} empty="No settings stored." />
        </Card>
      </div>}</ResourceView> : <Card className="mt-4"><p className="flex items-center gap-2 text-sm text-muted"><Lock className="h-4 w-4" /> Rule configuration and stored settings are administrator-only.</p></Card>}
    </div>
  )
}
