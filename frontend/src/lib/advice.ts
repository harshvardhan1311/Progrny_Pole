import { fmt } from './utils'
import { allowedPath, type Mode } from './role'

export type AdvicePriority = 'act' | 'watch' | 'know'

export interface Advisory {
  id: string
  priority: AdvicePriority
  kind: string
  title: string
  detail: string
  evidence: string[]
  action?: { label: string; path: string }
  provenance: string
}

export interface AdviceContext {
  irrigation?: any
  cropHealth?: any
  summary?: any
  alerts?: any
  weather?: any
  irrigationError?: boolean
  cropHealthError?: boolean
  summaryError?: boolean
  alertsError?: boolean
  weatherError?: boolean
}

const RECORDS_UNAVAILABLE = 'Cannot verify — records are unavailable. Retry from the panel notice'

interface AssistantAnswer {
  text: string
  basis: string
  boundary: string
}

const finite = (value: unknown): number => {
  if (value === null || value === undefined || value === '') return NaN
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : NaN
}

const actionFor = (mode: Mode, preferred: { label: string; path: string }, fallback: { label: string; path: string }) =>
  allowedPath(mode, preferred.path) ? preferred : fallback

const activeAlert = (alerts: any) => (alerts?.items ?? []).find((item: any) =>
  String(item.status ?? '').toLowerCase() === 'new' && ['critical', 'warning'].includes(String(item.severity ?? '').toLowerCase()))

function collectAdvisories(context: AdviceContext, mode: Mode): Advisory[] {
  const items: Advisory[] = []
  const irrigationItems = context.irrigation?.items ?? []
  const blocked = irrigationItems.find((item: any) => item?.decision?.safety_blocked)
  const open = irrigationItems.find((item: any) => item?.decision?.allow)
  const held = irrigationItems.find((item: any) => item?.decision && !item.decision.allow && !item.decision.safety_blocked)

  const alert = activeAlert(context.alerts)
  if (alert) {
    items.push({
      id: 'active-alert',
      priority: 'act',
      kind: 'Attention now',
      title: String(alert.title ?? 'Active alert'),
      detail: String(alert.message ?? 'Review the latest alert before proceeding.'),
      evidence: [`${String(alert.severity ?? 'unknown').toUpperCase()} · ${String(alert.category ?? 'event')}`, `Recorded ${fmt.date(alert.created_at)}`],
      action: { label: 'Open alerts', path: '/notifications' },
      provenance: alert.source ? String(alert.source) : 'stored record',
    })
  }

  if (blocked) {
    items.push({
      id: 'plc-interlock',
      priority: 'act',
      kind: 'PLC interlock',
      title: `${blocked.zone?.name ?? 'Irrigation zone'} is held by safety rules`,
      detail: String(blocked.decision?.reason ?? 'The PLC interlock is active.'),
      evidence: ['Web commands cannot bypass interlocks', 'PLC retains final authority'],
      action: { label: 'Inspect irrigation', path: '/irrigation' },
      provenance: 'irrigation rule engine',
    })
  } else if (open) {
    items.push({
      id: 'irrigation-window',
      priority: 'watch',
      kind: 'Irrigation window',
      title: `${open.zone?.name ?? 'Irrigation zone'} meets rule conditions`,
      detail: String(open.decision?.reason ?? 'All configured checks passed.'),
      evidence: ['Request still requires CONFIRM', 'PLC may refuse the command'],
      action: { label: 'Review request', path: '/irrigation' },
      provenance: 'irrigation rule engine',
    })
  } else if (held) {
    items.push({
      id: 'irrigation-rule',
      priority: 'watch',
      kind: 'Rule state',
      title: `${held.zone?.name ?? 'Irrigation zone'} is not ready`,
      detail: String(held.decision?.reason ?? 'Configured rule checks have not passed.'),
      evidence: ['Agronomic or availability checks', 'Not a PLC interlock'],
      action: { label: 'Inspect rules', path: '/irrigation' },
      provenance: 'irrigation rule engine',
    })
  }

  const risk = context.cropHealth?.risk
  if (risk && String(risk.level ?? '').toUpperCase() !== 'LOW') {
    items.push({
      id: 'disease-risk',
      priority: String(risk.level ?? '').toUpperCase() === 'HIGH' ? 'watch' : 'know',
      kind: 'Weather risk',
      title: risk.disease ? `${risk.disease} conditions are favourable` : 'Disease-conducive weather detected',
      detail: String(risk.explanation ?? 'Weather rules crossed a configured threshold.'),
      evidence: [String(risk.basis ?? 'weather rule'), `${risk.score ?? '—'} / 3 conditions met`, 'Risk is not image confirmation'],
      action: actionFor(mode, { label: 'Inspect crop health', path: '/crop-health' }, { label: 'Review crop guidance', path: '/recommendations' }),
      provenance: 'weather rule · not diagnosis',
    })
  }

  const moisture = finite(context.summary?.soil?.average_moisture_pct)
  if (Number.isFinite(moisture) && moisture < 30) {
    items.push({
      id: 'soil-moisture',
      priority: 'watch',
      kind: 'Sensor reading',
      title: 'Average soil moisture is below 30%',
      detail: 'Compare this field reading with the zone threshold before requesting water. Do not irrigate on this single value alone.',
      evidence: [`Latest week average ${fmt.number(moisture, 1)}%`, 'Zone rules decide timing'],
      action: actionFor(mode, { label: 'See sensor detail', path: '/field-monitoring' }, { label: 'See field profile', path: '/fields' }),
      provenance: context.summary?.source ?? 'field records',
    })
  }

  const observation = (context.weather?.observations ?? []).at(-1)
  if (observation && finite(observation.rainfall_mm) >= 2) {
    items.push({
      id: 'rainfall',
      priority: 'know',
      kind: 'Weather record',
      title: 'Recent rainfall may change the irrigation decision',
      detail: `${fmt.number(observation.rainfall_mm, 1)} mm recorded. Re-check soil moisture and zone rules before starting a cycle.`,
      evidence: [`Rainfall ${fmt.number(observation.rainfall_mm, 1)} mm`, 'Local observation, not forecast'],
      action: actionFor(mode, { label: 'View weather', path: '/weather' }, { label: 'Check crop guidance', path: '/recommendations' }),
      provenance: observation.source ?? 'field record',
    })
  }

  if (context.cropHealth?.model_status === 'MODEL_UNAVAILABLE') {
    items.push({
      id: 'model-status',
      priority: 'know',
      kind: 'Capability boundary',
      title: 'Image diagnosis is not connected',
      detail: 'Crop photographs can be stored and reviewed by a person. No AI disease label is generated without a configured model.',
      evidence: ['MODEL_UNAVAILABLE', 'Expert verification remains human'],
      action: actionFor(mode, { label: 'Open crop health', path: '/crop-health' }, { label: 'Review crop guidance', path: '/recommendations' }),
      provenance: 'system status',
    })
  }

  const order: Record<AdvicePriority, number> = { act: 0, watch: 1, know: 2 }
  return items.sort((a, b) => order[a.priority] - order[b.priority])
}

export function buildAdvisories(context: AdviceContext, mode: Mode = 'technician'): Advisory[] {
  return collectAdvisories(context, mode).slice(0, 3)
}

export function answerQuestion(question: string, context: AdviceContext, mode: Mode = 'technician'): AssistantAnswer {
  const q = question.toLowerCase()
  const advisories = collectAdvisories(context, mode)
  const commonBoundary = 'Rule-based guidance from stored records. Not a model prediction, diagnosis or yield forecast.'
  const asksToRegisterField = /register|new field|add field|field registration/.test(q)

  if (/water saving|save water|water.*sav|project.?target|baseline|efficient/.test(q)) {
    return {
      text: 'The 20% water saving is a PROJECT_TARGET. It is reported as measured only when litres from a sensor bed and a timer bed are recorded at the same soil-moisture band.',
      basis: 'Measured litres only; no projected or promised saving.',
      boundary: 'No achieved saving is claimed in this workspace.',
    }
  }

  if (!asksToRegisterField && /irrigat|water|pump|valve|cycle/.test(q)) {
    if (context.irrigationError) return {
      text: `${RECORDS_UNAVAILABLE}, then review the current zone rules and PLC state in Smart Irrigation.`,
      basis: 'Irrigation recommendations could not be loaded; no rule state was verified.',
      boundary: commonBoundary,
    }
    const blocked = advisories.find((item) => item.id === 'plc-interlock')
    const open = advisories.find((item) => item.id === 'irrigation-window')
    const held = advisories.find((item) => item.id === 'irrigation-rule')
    if (blocked) return {
      text: `${blocked.title}. ${blocked.detail} The web request has not been sent as a safe start.`,
      basis: blocked.evidence.join(' · '), boundary: commonBoundary,
    }
    if (open) return {
      text: `${open.title}. ${open.detail} An operator can review the request and type CONFIRM; the PLC still has final authority.`,
      basis: open.evidence.join(' · '), boundary: commonBoundary,
    }
    if (held) return {
      text: `${held.title}. ${held.detail} Review the failed checks in Smart Irrigation; this is a rule hold, not a safety interlock.`,
      basis: held.evidence.join(' · '), boundary: commonBoundary,
    }
    return {
      text: 'No irrigation recommendation is available right now. Open Smart Irrigation to see the zone checks and current PLC state.',
      basis: 'Irrigation recommendations were not evaluated or no zone exists.', boundary: commonBoundary,
    }
  }

  if (/disease|pest|leaf|blight|rust|mildew|image|photo/.test(q)) {
    if (context.cropHealthError) return {
      text: `${RECORDS_UNAVAILABLE}, then inspect the crop guidance records when they load.`,
      basis: 'Weather-derived risk records could not be loaded; no risk level was verified.',
      boundary: 'Weather rules detect risk only. No AI disease label is generated without a configured model; a person can still record a verified expert label.',
    }
    const risk = advisories.find((item) => item.id === 'disease-risk')
    const model = advisories.find((item) => item.id === 'model-status')
    return {
      text: risk ? `${risk.detail} ${model ? 'Image classification is unavailable, so verification stays with a person.' : ''}` : 'No elevated weather-derived disease risk is currently available. Uploaded photographs can still be reviewed by a person; no AI label is generated without a configured model.',
      basis: [risk?.evidence.join(' · '), model?.evidence.join(' · ')].filter(Boolean).join(' · ') || 'No current risk record.',
      boundary: 'Weather rules detect risk only. No AI disease label is generated without a configured model; a person can still record a verified expert label.',
    }
  }

  if (/recommend|suitab|which crop/.test(q)) {
    return {
      text: 'Open Crop Health & Recommendations. Choose a field or enter soil readings, then choose “Check crops”. Each result shows the rule basis, missing information and caveats.',
      basis: 'POST /api/recommendations/evaluate uses stored field/soil context and configured rule bands.',
      boundary: 'Suitability is guidance, not a yield promise or disease diagnosis.',
    }
  }

  if (/harvest|production|production record/.test(q)) {
    return {
      text: 'Open Production Records and choose “Record harvest”. Enter the field, linked crop if available, harvest date and quantity in kg. Only enter what you actually harvested.',
      basis: 'Production records are stored through /api/production.',
      boundary: 'The platform does not generate yield, forecasts or quality grades.',
    }
  }

  if (/activity|audit|\blogs?\b|excel|xlsx/.test(q)) {
    return {
      text: 'Activity logs are in Technician mode → Activity Log. Choose a period and use “Download Excel”. If you are signed in as a farmer, ask a technician or administrator for the workbook.',
      basis: 'AuditLog entries exported as .xlsx from /api/analytics/activity.xlsx.',
      boundary: 'The full audit trail is technician-only; a logged request is not proof of physical execution.',
    }
  }

  if (/moisture|soil|\bph\b|nutrient|fert/.test(q)) {
    if (context.summaryError) return {
      text: `${RECORDS_UNAVAILABLE}, then check field records in ${mode === 'farmer' ? 'My Fields' : 'Soil Intelligence'}.`,
      basis: 'Analytics summary could not be loaded; no sensor reading was verified.',
      boundary: 'Indicative readings, not laboratory certification or fertiliser prescription.',
    }
    const moisture = advisories.find((item) => item.id === 'soil-moisture')
    const indicativePh = finite(context.summary?.soil?.indicative_ph)
    return {
      text: moisture ? `${moisture.detail} Indicative pH is ${Number.isFinite(indicativePh) ? fmt.number(indicativePh, 2) : '—'}; it is not a nutrient measurement.` : `${mode === 'farmer' ? 'Field soil snapshots are available in My Fields.' : 'Soil readings are available in Soil Intelligence.'} Moisture and indicative pH do not determine nutrient concentration.`,
      basis: moisture?.evidence.join(' · ') ?? 'Latest field records only.',
      boundary: 'Indicative readings, not laboratory certification or fertiliser prescription.',
    }
  }

  if (/forecast|weather|rain|humidity|temperature/.test(q)) {
    if (context.weatherError) return {
      text: `${RECORDS_UNAVAILABLE}, then check local field observations when they load.`,
      basis: 'Weather observations could not be loaded; no current condition was verified.',
      boundary: 'No forecast values are invented when the provider is not configured.',
    }
    const rain = advisories.find((item) => item.id === 'rainfall')
    return {
      text: rain ? rain.detail : 'Use local field observations for current conditions. External forecast data is labelled separately and stays AWAITING_CONFIGURATION until a provider is connected.',
      basis: rain?.evidence.join(' · ') ?? 'Local weather observation register.',
      boundary: 'No forecast values are invented when the provider is not configured.',
    }
  }

  if (asksToRegisterField) {
    return {
      text: 'Open My Fields to see the fields already assigned. New fields are registered by an administrator in Technician mode → Fields. Ask your administrator to add the field; your current role cannot create it.',
      basis: 'Field creation is gated to administrator in /api/fields.',
      boundary: 'No farmer permission or backend change is implied.',
    }
  }

  return {
    text: 'I can explain irrigation rules, sensor readings, weather risk, capability limits and the water-saving target using current records. Choose a prompt below or open the relevant module for the full evidence trail.',
    basis: 'Deterministic answers from stored data and configured rules.',
    boundary: commonBoundary,
  }
}

export interface SensorInterpretation {
  label: string
  value: string
  meaning: string
  tone: 'ok' | 'watch' | 'bad'
}

export function interpretSensorReading(reading: any, node?: any): SensorInterpretation[] {
  const rows: SensorInterpretation[] = []
  const moisture = finite(reading?.soil_moisture)
  if (Number.isFinite(moisture)) {
    rows.push({
      label: 'Soil moisture',
      value: `${fmt.number(moisture, 1)}%`,
      meaning: moisture < 30
        ? 'Below the common 30% starter band. Confirm against the zone threshold before requesting water.'
        : moisture > 60
          ? 'Above the common upper band. Check drainage and sensor placement before irrigation.'
          : 'Inside the indicative band. Zone rules still decide timing.',
      tone: moisture < 30 || moisture > 60 ? 'watch' : 'ok',
    })
  }
  const ph = finite(reading?.soil_ph)
  if (Number.isFinite(ph)) {
    const outside = ph < 5.5 || ph > 7.5
    rows.push({
      label: 'Indicative pH', value: fmt.number(ph, 2),
      meaning: outside ? 'Outside the common crop band. Confirm with a handheld meter; no nutrient dose is inferred.' : 'Inside the common crop band. Confirm with a handheld meter before acting.',
      tone: outside ? 'watch' : 'ok',
    })
  }
  const temperature = finite(reading?.temperature)
  const humidity = finite(reading?.humidity)
  if (Number.isFinite(temperature)) {
    const abnormal = temperature < 5 || temperature > 38
    rows.push({
      label: 'Temperature', value: `${fmt.number(temperature, 1)}°C`,
      meaning: abnormal ? 'Outside the usual operating band. Inspect the sensor before treating this as a field value.' : 'Inside the usual operating band.',
      tone: abnormal ? 'bad' : 'ok',
    })
  }
  if (Number.isFinite(humidity)) {
    const high = humidity >= 85
    rows.push({
      label: 'Humidity', value: `${fmt.number(humidity, 0)}%`,
      meaning: high ? 'High humidity supports disease-conducive conditions when leaves stay wet. Inspect crops; this is risk, not diagnosis.' : 'No configured humidity threshold crossed.',
      tone: high ? 'watch' : 'ok',
    })
  }
  const battery = finite(node?.battery_voltage)
  if (Number.isFinite(battery)) {
    rows.push({
      label: 'Node battery', value: `${fmt.number(battery, 2)} V`,
      meaning: battery < 3.4 ? 'Low node voltage. Schedule service; readings may become intermittent.' : 'Node voltage is nominal.',
      tone: battery < 3.4 ? 'watch' : 'ok',
    })
  }
  return rows.slice(0, 5)
}

export const SUGGESTED_QUESTIONS = [
  'How do I register a new field?',
  'How do I record a harvest?',
  'How do I check crop recommendations?',
  'Why is irrigation held?',
  'How do I download activity logs?',
]
