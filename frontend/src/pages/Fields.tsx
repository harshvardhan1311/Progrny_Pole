import { Sparkles } from 'lucide-react'
import { Badge, Card, EmptyState, ErrorBox, PageHeader, ResourceView, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function Fields() {
  const { fields, selectedField, setSelectedField, status } = useApp()
  const profile = useResource<any>(selectedField ? `/api/fields/${selectedField}/profile` : null)
  const irrigation = useResource<any>(selectedField ? '/api/irrigation/recommendations' : null, [], 15000)
  const alerts = useResource<any>(selectedField ? '/api/alerts?limit=50' : null, [], 15000)

  const zoneRows = Array.isArray(irrigation.data?.items) ? irrigation.data.items : []
  const fieldZones = zoneRows.filter((item: any) => String(item.zone?.field_id) === String(selectedField))
  const blockedZones = fieldZones.filter((item: any) => item.decision?.safety_blocked)
  const heldZones = fieldZones.filter((item: any) => item.decision && !item.decision.allow && !item.decision.safety_blocked)
  const readyZones = fieldZones.filter((item: any) => item.decision?.allow)
  const zoneWord = (count: number) => `zone${count === 1 ? '' : 's'}`
  const ruleState = fieldZones.length === 0
    ? 'No irrigation zones configured for this field.'
    : blockedZones.length > 0
      ? `${blockedZones.length} ${zoneWord(blockedZones.length)} held by PLC safety interlocks; web requests cannot bypass them.`
      : heldZones.length > 0
        ? `${heldZones.length} ${zoneWord(heldZones.length)} held by rule checks, not by an interlock.`
        : readyZones.length === fieldZones.length
          ? 'All zones pass the current rule checks; a request still needs operator confirmation.'
          : `${readyZones.length} of ${fieldZones.length} ${zoneWord(fieldZones.length)} pass the current rule checks.`
  const alertRows = Array.isArray(alerts.data?.items) ? alerts.data.items : []
  const latestAlert = alertRows.find((item: any) => String(item.field_id) === String(selectedField))

  const askAboutNewField = () => {
    window.dispatchEvent(new CustomEvent('progeny:ask-advisor', {
      detail: { question: 'How do I register a new field?' },
    }))
  }

  return (
    <div>
      <PageHeader
        title="My Fields"
        subtitle="Where your crops, soil readings and irrigation records belong. Select a field to see its current profile."
        visual="/images/saffron-rajmash-intercrop.webp"
        actions={<><SourceTag source={status?.source} /><button className="btn-outline" onClick={askAboutNewField}><Sparkles className="h-4 w-4" aria-hidden /> Need a new field?</button></>}
      />
      {fields.length === 0
        ? <EmptyState title="No fields assigned" message="Ask your administrator to register a field. The help assistant can explain the process." />
        : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {fields.map((field) => {
            const active = String(field.id) === String(selectedField)
            return <button key={field.id} onClick={() => setSelectedField(String(field.id))} aria-pressed={active} className={`sheet p-5 text-left ${active ? 'border-forest' : ''}`}>
              <p className="font-semibold">{field.name}</p>
              <p className="mt-1 text-xs text-muted">{field.code} · {fmt.number(field.area_ha, 2)} ha</p>
              <p className="mt-3 text-xs text-muted">{active ? 'Selected' : 'Select this field'}</p>
            </button>
          })}
        </div>}
      <Card className="mt-4">
        <h2 className="section-title mb-2">Selected field profile</h2>
        {selectedField ? <ResourceView state={profile}>
          {(data) => {
            const soilRows = Array.isArray(data.soil) ? data.soil : []
            const latestSoil = soilRows[soilRows.length - 1]
            return <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="label">Field</p><p className="text-sm">{data.field?.name ?? '—'}</p></div>
              <div><p className="label">Indicative pH</p><p className="text-sm">{fmt.number(latestSoil?.ph, 2)}</p></div>
              <div><p className="label">Soil moisture</p><p className="text-sm">{fmt.number(latestSoil?.moisture, 1)}%</p></div>
              <div><p className="label">Latest reading</p><p className="text-sm">{fmt.date(latestSoil?.ts)}</p></div>
            </div>
          }}
        </ResourceView> : <p className="mt-3 text-xs text-muted">Select a field above to load its profile.</p>}
      </Card>
      <Card className="mt-4">
        <h2 className="section-title mb-2">Irrigation &amp; alerts for this field</h2>
        {selectedField ? <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="label">Zones &amp; rule state (records)</p>
            {irrigation.error
              ? <ErrorBox message={`Could not load irrigation rules: ${irrigation.error}`} retry={irrigation.reload} />
              : irrigation.loading && !irrigation.data
                ? <p className="mt-1 text-sm text-muted">Loading zone rules…</p>
                : <><p className="mt-1 text-sm">{fieldZones.length} configured {zoneWord(fieldZones.length)}</p><p className="mt-1 text-xs text-muted">{ruleState}</p></>}
          </div>
          <div>
            <p className="label">Latest field alert (record)</p>
            {alerts.error
              ? <ErrorBox message={`Could not load alerts: ${alerts.error}`} retry={alerts.reload} />
              : alerts.loading && !alerts.data
                ? <p className="mt-1 text-sm text-muted">Loading alerts…</p>
                : latestAlert
                  ? <div className="mt-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{latestAlert.title}</span><Badge value={latestAlert.severity} /></div>
                    <p className="mt-1 text-xs text-muted">{fmt.date(latestAlert.created_at)} · {latestAlert.message}</p>
                  </div>
                  : <p className="mt-1 text-sm text-muted">No alert recorded for this field.</p>}
          </div>
        </div> : <p className="mt-3 text-xs text-muted">Select a field above to load its irrigation and alert records.</p>}
        <p className="mt-3 text-xs text-muted">These are stored rules and alert records, not proof that water was pumped or that the PLC executed a command. The PLC retains final safety authority.</p>
      </Card>
      <p className="mt-4 text-xs text-muted">Fields are registered by an administrator. The assistant can explain “How do I register a new field?” without changing your permissions.</p>
    </div>
  )
}
