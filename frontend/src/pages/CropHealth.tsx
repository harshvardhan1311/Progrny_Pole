import { useRef, useState, type FormEvent } from 'react'
import { Camera, CheckCircle2, ShieldAlert, UploadCloud } from 'lucide-react'
import { Badge, Card, EmptyState, Field, Modal, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { TrendChart } from '../components/charts'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

const CLASS_LABELS = ['Early Blight', 'Late Blight', 'Rust', 'Powdery Mildew', 'Healthy', 'Other']

function mediaUrl(path?: string | null) {
  if (!path) return ''
  const name = String(path).split(/[\\/]/).pop()
  return name ? `/media/${encodeURIComponent(name)}` : ''
}

export function CropHealth() {
  const { toast, fields, status } = useApp()
  const { can } = useAuth()
  const health = useResource<any>('/api/crop-health', [], 15000)
  const weather = useResource<any>('/api/analytics/series?metric=temperature&hours=168', [], 15000)
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploadField, setUploadField] = useState('')
  const [verifying, setVerifying] = useState<any>(null)
  const [expertLabel, setExpertLabel] = useState(CLASS_LABELS[0])
  const [expertNotes, setExpertNotes] = useState('')

  const upload = async (event: FormEvent) => {
    event.preventDefault()
    const file = fileInput.current?.files?.[0]
    if (!file) { toast('Choose a crop photograph first.', 'error'); return }
    const form = new FormData()
    form.append('file', file)
    if (uploadField) form.append('field_id', uploadField)
    try {
      await api.upload('/api/crop-images', form)
      toast('Photograph stored with status PENDING_ANALYSIS.', 'success')
      if (fileInput.current) fileInput.current.value = ''
      health.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const analyze = async (image: any) => {
    try {
      const result = await api.post(`/api/crop-images/${image.id}/analyze`)
      toast(result.status === 'MODEL_UNAVAILABLE'
        ? 'No AI model is connected. No prediction was invented.'
        : `Status: ${result.status}`, result.status === 'MODEL_UNAVAILABLE' ? 'info' : 'success')
      health.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  const saveVerification = async (event: FormEvent) => {
    event.preventDefault()
    if (!verifying) return
    try {
      await api.post(`/api/crop-images/${verifying.id}/verify`, { label: expertLabel, notes: expertNotes })
      toast('Expert verification recorded.', 'success')
      setVerifying(null); setExpertNotes(''); health.reload()
    } catch (error) { toast((error as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader title="Crop Health & Disease Intelligence"
        visual="/images/apple-leaf-inspection.webp"
        subtitle="Weather-based risk is explicitly separate from image-confirmed classification. No inference is claimed without a connected model."
        actions={<SourceTag source={status?.source} />} />

      <ResourceView state={health}>{(data) => <>
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h2 className="section-title">Level 1 — Weather-based disease risk</h2>
                <p className="text-xs text-muted">Rule-based risk for apple scab. Not a diagnosis or image classification.</p></div>
              <Badge value={data.risk.level} />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-canvas p-3"><p className="label">Potential disease</p><p className="font-semibold">{data.risk.disease ?? 'No elevated risk identified'}</p></div>
              <div className="rounded-2xl bg-canvas p-3"><p className="label">Risk score</p><p className="font-semibold">{data.risk.score} / 3 conditions</p></div>
              <div className="rounded-2xl bg-canvas p-3"><p className="label">Basis</p><p className="text-xs font-medium">{data.risk.basis}</p></div>
            </div>
            <p className="mt-3 text-sm"><strong>Explanation:</strong> {data.risk.explanation}</p>
            <p className="mt-2 rounded-2xl border border-tertiary/40 bg-tertiary-container p-3 text-sm text-on-tertiary-container"><strong>Inspection action:</strong> {data.risk.action}</p>
            {can('technical_operator') && <button className="btn-outline mt-3" onClick={async () => {
              try {
                const field = fields[0]?.id
                const result = await api.post('/api/crop-health/risk', { field_id: field, crop: 'apple', leaf_wetness_hours: 7 })
                toast(`Risk recorded: ${result.risk.level}`, 'success')
              } catch (error) { toast((error as Error).message, 'error') }
            }}>Record current risk assessment</button>}
          </Card>

          <Card>
            <h2 className="section-title mb-3">Level 2 — Image analysis status</h2>
            <div className={`rounded-2xl border p-4 ${data.model_status === 'CONNECTED' ? 'border-forest bg-forest/5' : 'border-danger/30 bg-danger/5'}`}>
              <ShieldAlert className="h-5 w-5 text-error-strong" aria-hidden />
              <p className="mt-2 mono font-semibold">{data.model_status}</p>
              <p className="mt-1 text-sm text-muted">{data.model_status === 'MODEL_UNAVAILABLE'
                ? 'No trained model endpoint is configured. Uploaded images remain PENDING_ANALYSIS or MODEL_UNAVAILABLE.'
                : 'A model endpoint is configured. Predictions still require expert verification.'}</p>
            </div>
            <p className="mt-3 text-xs text-muted">Configured classes: {data.model_classes.join(', ')}. These are example classes, not evidence that a model is trained or deployed.</p>
            <div className="mt-3"><TrendChart points={weather.data?.points ?? []} title="Temperature context" unit="°C" color="var(--color-error)" height={150} /></div>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="h-fit">
            <h2 className="section-title mb-3">Upload crop photograph</h2>
            <form className="space-y-3" onSubmit={upload}>
              <Field label="Field"><select className="input" value={uploadField} onChange={(e) => setUploadField(e.target.value)}>
                <option value="">Not specified</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
              </select></Field>
              <Field label="Photograph" hint="JPEG, PNG or WebP up to 12 MB">
                <input ref={fileInput} className="input" type="file" accept="image/jpeg,image/png,image/webp" required />
              </Field>
              <button className="btn-primary w-full" type="submit"><UploadCloud className="h-4 w-4" /> Store photograph</button>
            </form>
            <p className="mt-3 text-xs text-muted">Images are stored through the backend upload API. No local browser-only persistence is used.</p>
          </Card>

          <Card>
            <h2 className="section-title mb-3">Image history</h2>
            {data.images.length === 0 ? <EmptyState title="No photographs yet" message="Upload a crop photograph or connect an ESP32-CAM gateway." /> : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.images.map((image: any) => <article key={image.id} className="overflow-hidden rounded-2xl border border-line">
                  <div className="grid h-32 place-items-center bg-canvas text-muted">
                    {mediaUrl(image.file_path)
                      ? <img src={mediaUrl(image.file_path)} alt={image.original_name} className="h-full w-full object-cover" />
                      : <span className="flex flex-col items-center gap-1 text-xs"><Camera className="h-5 w-5" /> No image file attached</span>}
                  </div>
                  <div className="space-y-2 p-3 text-xs">
                    <p className="truncate font-semibold" title={image.original_name}>{image.original_name}</p>
                    <div className="flex flex-wrap items-center gap-1"><Badge value={image.ai_status} /><SourceTag source={image.source} /></div>
                    <p className="text-muted">{fmt.date(image.created_at)} · Field {image.field_id ?? '—'}</p>
                    {image.predicted_class && <p>Suggested class: <strong>{image.predicted_class}</strong> ({fmt.number(image.confidence * 100, 0)}%)</p>}
                    {image.expert_verified && <p className="flex items-center gap-1 text-forest"><CheckCircle2 className="h-3.5 w-3.5" /> Expert: {image.expert_label}</p>}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {can('technical_operator') && <button className="btn-outline py-1 text-xs" onClick={() => analyze(image)}>Run analysis</button>}
                      {can('technical_operator') && <button className="btn-outline py-1 text-xs" onClick={() => { setVerifying(image); setExpertLabel(CLASS_LABELS[0]) }}>Verify</button>}
                    </div>
                  </div>
                </article>)}
              </div>
            )}
          </Card>
        </div>

        <Card className="mt-4">
          <h2 className="section-title mb-3">Image register</h2>
          <SimpleTable columns={[
            { key: 'original_name', label: 'File' },
            { key: 'ai_status', label: 'AI status', render: (r) => <Badge value={r.ai_status} /> },
            { key: 'predicted_class', label: 'Suggested class' },
            { key: 'expert_label', label: 'Expert label' },
            { key: 'created_at', label: 'Uploaded', render: (r) => fmt.date(r.created_at) },
          ]} rows={data.images} empty="No images recorded." />
        </Card>
      </>}</ResourceView>

      <Modal open={Boolean(verifying)} title="Expert verification" onClose={() => setVerifying(null)}>
        <form className="space-y-3" onSubmit={saveVerification}>
          <Field label="Verified label"><select className="input" value={expertLabel} onChange={(e) => setExpertLabel(e.target.value)}>
            {CLASS_LABELS.map((label) => <option key={label} value={label}>{label}</option>)}
          </select></Field>
          <Field label="Notes"><textarea className="input min-h-24" value={expertNotes} onChange={(e) => setExpertNotes(e.target.value)} placeholder="Symptoms, location, reviewer…" /></Field>
          <p className="text-xs text-muted">Verification is a human judgement recorded in the database; it is not generated by the platform.</p>
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => setVerifying(null)}>Cancel</button><button className="btn-primary" type="submit">Save verification</button></div>
        </form>
      </Modal>
    </div>
  )
}
