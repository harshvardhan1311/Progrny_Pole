import { useState } from 'react'
import { Download } from 'lucide-react'
import { Badge, Card, Field, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function ActivityLog() {
  const { toast, status } = useApp()
  const [days, setDays] = useState(30)
  const [busy, setBusy] = useState(false)
  const activity = useResource<any>(`/api/analytics/activity?days=${days}`, [days])
  const rows = activity.data?.items ?? []

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      const filename = `progeny-activity-${new Date().toISOString().slice(0, 10)}.xlsx`
      await api.download(`/api/analytics/activity.xlsx?days=${days}`, filename)
      toast('Activity workbook downloaded.', 'success')
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Activity Log"
        subtitle="Recorded actions and outcomes from PROGENY. A logged request is not proof of physical execution."
        visual="/images/lora-field-gateway.webp"
        actions={<SourceTag source={status?.source} />}
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Period"><select className="input w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 365 days</option>
          </select></Field>
          <button className="btn-primary ml-auto" disabled={busy} onClick={download} aria-busy={busy}>
            <Download className="h-4 w-4" aria-hidden /> {busy ? 'Preparing…' : 'Download Excel'}
          </button>
        </div>
        <ResourceView state={activity}>
          {(data) => <SimpleTable
            columns={[
              { key: 'timestamp', label: 'Time', render: (r) => fmt.date(r.timestamp) },
              { key: 'actor', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'target', label: 'Target' },
              { key: 'result', label: 'Result', render: (r) => <Badge value={r.result} /> },
            ]}
            rows={rows}
            empty="No activity recorded in this period."
          />}
        </ResourceView>
        <p className="mt-3 text-xs text-muted">{activity.data?.note} The workbook also includes the full detail column.</p>
      </Card>
    </div>
  )
}
