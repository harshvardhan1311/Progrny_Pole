import {
  Activity, AlertTriangle, Bell, Bug, CalendarDays, CloudSun, Cpu, Droplets,
  FlaskConical, Gauge, LayoutDashboard, Leaf, Map, Radio, Settings,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  short: string
  icon: LucideIcon
  group: string
}

export const FARMER_NAV: NavItem[] = [
  { path: '/', label: 'Overview', short: 'Home', icon: LayoutDashboard, group: 'Farm' },
  { path: '/fields', label: 'My Fields', short: 'My Fields', icon: Map, group: 'Farm' },
  { path: '/recommendations', label: 'Crop Health & Recommendations', short: 'Crop Health', icon: Leaf, group: 'Grow' },
  { path: '/crops', label: 'Crop Management', short: 'Crops', icon: CalendarDays, group: 'Grow' },
  { path: '/production', label: 'Production Records', short: 'Harvest', icon: Gauge, group: 'Grow' },
  { path: '/irrigation', label: 'Irrigation', short: 'Irrigation', icon: Droplets, group: 'Farm' },
  { path: '/notifications', label: 'Alerts', short: 'Alerts', icon: Bell, group: 'Farm' },
]

export const TECHNICIAN_NAV: NavItem[] = [
  { path: '/', label: 'Overview', short: 'Overview', icon: LayoutDashboard, group: 'Operations' },
  { path: '/field-monitoring', label: 'Live Field Monitoring', short: 'Live Field', icon: Radio, group: 'Operations' },
  { path: '/irrigation', label: 'Smart Irrigation', short: 'Irrigation', icon: Droplets, group: 'Operations' },
  { path: '/crop-health', label: 'Crop Health & Disease', short: 'Crop Health', icon: Bug, group: 'Intelligence' },
  { path: '/intrusion', label: 'Animal Intrusion', short: 'Intrusion', icon: AlertTriangle, group: 'Intelligence' },
  { path: '/weather', label: 'Weather & Environment', short: 'Weather', icon: CloudSun, group: 'Intelligence' },
  { path: '/fields', label: 'Fields', short: 'Fields', icon: Map, group: 'Agriculture' },
  { path: '/recommendations', label: 'Crop Health & Recommendations', short: 'Recommend', icon: Leaf, group: 'Agriculture' },
  { path: '/crops', label: 'Crop Management', short: 'Crops', icon: CalendarDays, group: 'Agriculture' },
  { path: '/production', label: 'Production Records', short: 'Production', icon: Gauge, group: 'Agriculture' },
  { path: '/jeevamrit', label: 'Jeevamrit Laboratory', short: 'Jeevamrit', icon: FlaskConical, group: 'Agriculture' },
  { path: '/soil', label: 'Soil Intelligence', short: 'Soil', icon: Leaf, group: 'Agriculture' },
  { path: '/field-identity', label: 'Digital Field Identity', short: 'Field ID', icon: Map, group: 'Agriculture' },
  { path: '/analytics', label: 'Analytics & Reports', short: 'Analytics', icon: Gauge, group: 'Insights' },
  { path: '/devices', label: 'Device & Network Management', short: 'Devices', icon: Cpu, group: 'Insights' },
  { path: '/notifications', label: 'Notifications', short: 'Alerts', icon: Bell, group: 'Insights' },
  { path: '/activity', label: 'Activity Log', short: 'Activity', icon: Activity, group: 'Insights' },
  { path: '/settings', label: 'System Settings', short: 'Settings', icon: Settings, group: 'Insights' },
]

export const FARMER_GROUPS = ['Farm', 'Grow']

export const TECHNICIAN_GROUPS = ['Operations', 'Intelligence', 'Agriculture', 'Insights']
