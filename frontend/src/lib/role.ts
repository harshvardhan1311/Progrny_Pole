import type { Role } from './types'

export type Mode = 'farmer' | 'technician'

const FARMER_PATHS = new Set([
  '/', '/fields', '/recommendations', '/crops', '/production', '/irrigation', '/notifications',
])

const TECHNICIAN_PATHS = new Set([
  '/', '/field-monitoring', '/irrigation', '/crop-health', '/intrusion', '/weather',
  '/fields', '/recommendations', '/crops', '/production', '/jeevamrit', '/analytics',
  '/devices', '/notifications', '/activity', '/settings', '/soil', '/field-identity',
])

export function modeForRole(role: Role | undefined): Mode {
  return role === 'technical_operator' || role === 'administrator' ? 'technician' : 'farmer'
}

export function allowedPath(mode: Mode, path: string): boolean {
  return (mode === 'farmer' ? FARMER_PATHS : TECHNICIAN_PATHS).has(path)
}

export function isKnownPath(path: string): boolean {
  return FARMER_PATHS.has(path) || TECHNICIAN_PATHS.has(path)
}
