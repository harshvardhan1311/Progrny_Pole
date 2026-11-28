export type Row = Record<string, any> & { id?: number }

export type Role = 'administrator' | 'farmer' | 'technical_operator'

export interface User {
  email: string
  name: string
  role: Role
  farm_id?: number | null
}

export interface SystemStatus {
  demo_mode: boolean
  source: string
  connections: Record<string, {
    state: string
    connected?: boolean
    host?: string | null
    error?: string | null
    [key: string]: unknown
  }>
  database: string
  server_time: string
  telemetry_schema: string
}

export interface LoginResponse {
  token: string
  user: User
}

export interface ApiList<T = Row> {
  items: T[]
  source?: string
  [key: string]: any
}

export interface NavItem {
  path: string
  label: string
  icon: string
  group: string
}

export interface Toast {
  id: string
  message: string
  tone: 'success' | 'error' | 'info'
}
