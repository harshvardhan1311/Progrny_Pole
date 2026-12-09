import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { fmt } from '../lib/utils'

export type Point = { ts: string; value: number | null; label?: string }

const axis = { stroke: 'var(--color-muted)', fontSize: 11 }
const tooltipStyle = { borderRadius: 12, border: '1px solid var(--color-outline-variant)', fontSize: 12, boxShadow: '0 8px 24px rgba(23,67,49,0.10)' }
const gridStroke = 'var(--color-outline-variant)'

function prepare(points: Point[], max = 120) {
  return points.slice(-max).map((p) => ({
    time: fmt.date(p.ts),
    value: p.value,
    series: p.label ?? 'Reading',
  }))
}

export function TrendChart({ points, title, unit = '', color = 'var(--color-primary)', height = 220, type = 'line' }: {
  points: Point[]; title: string; unit?: string; color?: string; height?: number; type?: 'line' | 'area'
}) {
  const data = prepare(points)
  if (!data.length) return <div className="flex h-[220px] items-center justify-center text-sm text-muted">No readings in this period.</div>
  const Chart = type === 'area' ? AreaChart : LineChart
  return (
    <div className="w-full" style={{ height }} role="img" aria-label={`${title} trend chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="time" {...axis} tickLine={false} minTickGap={40} />
          <YAxis {...axis} tickLine={false} width={52} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${fmt.number(v)} ${unit}`, title]} />
          {type === 'area'
            ? <Area type="monotone" dataKey="value" stroke={color} fill={color} fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
            : <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />}
        </Chart>
      </ResponsiveContainer>
    </div>
  )
}

export function MultiLineChart({ series, unit = '', height = 240 }: {
  series: { name: string; color: string; points: Point[] }[]; unit?: string; height?: number
}) {
  const all = series.flatMap((s) => s.points)
  if (!all.length) return <div className="flex h-[240px] items-center justify-center text-sm text-muted">No readings in this period.</div>
  const base = prepare(all).slice(-100)
  const times = [...new Set(base.map((p) => p.time))]
  const data = times.map((time) => {
    const row: Record<string, string | number | null> = { time }
    series.forEach((s) => {
      const match = prepare(s.points).find((p) => p.time === time)
      row[s.name] = match?.value ?? null
    })
    return row
  })
  return (
    <div className="w-full" style={{ height }} role="img" aria-label="Multi-series chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="time" {...axis} tickLine={false} minTickGap={40} />
          <YAxis {...axis} tickLine={false} width={52} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, name) => [`${fmt.number(v)} ${unit}`, String(name)]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => <Line key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function BarPanel({ data, xKey, yKey, unit = '', color = 'var(--color-leaf)', height = 220 }: {
  data: any[]; xKey: string; yKey: string; unit?: string; color?: string; height?: number
}) {
  if (!data.length) return <div className="flex h-[220px] items-center justify-center text-sm text-muted">No records in this period.</div>
  return (
    <div className="w-full" style={{ height }} role="img" aria-label="Bar chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.slice(-30)} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey={xKey} {...axis} tickLine={false} />
          <YAxis {...axis} tickLine={false} width={52} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${fmt.number(v)} ${unit}`, yKey]} />
          <Bar dataKey={yKey} fill={color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
