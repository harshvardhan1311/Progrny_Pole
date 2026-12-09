import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, socketUrl, tokenStore } from '../lib/api'
import type { ApiList, Row, SystemStatus, Toast } from '../lib/types'
import { useAuth } from './AuthContext'

interface AppValue {
  status: SystemStatus | null
  farms: Row[]
  fields: Row[]
  alerts: Row[]
  selectedFarm: string
  selectedField: string
  setSelectedFarm: (value: string) => void
  setSelectedField: (value: string) => void
  toasts: Toast[]
  toast: (message: string, tone?: Toast['tone']) => void
  dismiss: (id: string) => void
  refresh: () => void
  lastEvent: Row | null
  socketState: string
}

const AppContext = createContext<AppValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [farms, setFarms] = useState<Row[]>([])
  const [fields, setFields] = useState<Row[]>([])
  const [alerts, setAlerts] = useState<Row[]>([])
  const [toasts, setToasts] = useState<Toast[]>([])
  const [selectedFarm, setSelectedFarm] = useState('')
  const [selectedField, setSelectedField] = useState('')
  const [lastEvent, setLastEvent] = useState<Row | null>(null)
  const [socketState, setSocketState] = useState('DISCONNECTED')
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  const dismiss = useCallback((id: string) => setToasts((items) => items.filter((t) => t.id !== id)), [])
  const toast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = crypto.randomUUID()
    setToasts((items) => [...items.slice(-3), { id, message, tone }])
    window.setTimeout(() => dismiss(id), 6500)
  }, [dismiss])

  useEffect(() => {
    if (!user) return
    Promise.allSettled([
      api.get<SystemStatus>('/api/system/status'),
      api.get<ApiList>('/api/farms'),
      api.get<ApiList>('/api/fields'),
      api.get<ApiList>('/api/alerts?limit=20'),
    ]).then(([s, f, fi, a]) => {
      if (s.status === 'fulfilled') setStatus(s.value)
      if (f.status === 'fulfilled') {
        setFarms(f.value.items)
        setSelectedFarm((current) => current || String(f.value.items[0]?.id ?? ''))
      }
      if (fi.status === 'fulfilled') {
        setFields(fi.value.items)
        setSelectedField((current) => current || String(fi.value.items[0]?.id ?? ''))
      }
      if (a.status === 'fulfilled') setAlerts(a.value.items)
    })
  }, [user, version])

  const socketRef = useRef<WebSocket | null>(null)
  const reconnectDelayRef = useRef(1000)
  useEffect(() => {
    if (!tokenStore.get()) return
    let active = true
    let timer = 0
    reconnectDelayRef.current = 1000
    const connect = () => {
      if (!active) return
      const socket = new WebSocket(socketUrl())
      socketRef.current = socket
      socket.onopen = () => {
        reconnectDelayRef.current = 1000
        setSocketState('CONNECTED')
      }
      socket.onclose = () => {
        setSocketState('DISCONNECTED')
        if (active) {
          timer = window.setTimeout(connect, reconnectDelayRef.current)
          reconnectDelayRef.current = Math.min(reconnectDelayRef.current * 2, 30000)
        }
      }
      socket.onerror = () => socket.close()
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as Row
          if (payload.type === 'ping') return
          setLastEvent(payload)
          if (['telemetry', 'alert', 'irrigation', 'plc_fault'].includes(String(payload.type))) {
            api.get<ApiList>('/api/alerts?limit=20').then((result) => setAlerts(result.items)).catch(() => {})
          }
        } catch { /* ignore malformed frames */ }
      }
    }
    connect()
    return () => { active = false; window.clearTimeout(timer); socketRef.current?.close() }
  }, [user])

  const value = useMemo(() => ({
    status, farms, fields, alerts, selectedFarm, selectedField,
    setSelectedFarm, setSelectedField, toasts, toast, dismiss, refresh, lastEvent, socketState,
  }), [status, farms, fields, alerts, selectedFarm, selectedField, toasts, toast, dismiss, refresh, lastEvent, socketState])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const value = useContext(AppContext)
  if (!value) throw new Error('AppProvider is missing')
  return value
}
