import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Shell } from './components/Shell'
import { LoadingScreen } from './components/LoadingScreen'
import { NotFound } from './components/NotFound'
import { useAuth } from './context/AuthContext'
import { allowedPath, isKnownPath, modeForRole } from './lib/role'

const ActivityLog = lazy(() => import('./pages/ActivityLog').then((module) => ({ default: module.ActivityLog })))
const Analytics = lazy(() => import('./pages/Analytics').then((module) => ({ default: module.Analytics })))
const Crops = lazy(() => import('./pages/Crops').then((module) => ({ default: module.Crops })))
const CropHealth = lazy(() => import('./pages/CropHealth').then((module) => ({ default: module.CropHealth })))
const Devices = lazy(() => import('./pages/Devices').then((module) => ({ default: module.Devices })))
const FieldIdentity = lazy(() => import('./pages/FieldIdentity').then((module) => ({ default: module.FieldIdentity })))
const FieldMonitoring = lazy(() => import('./pages/FieldMonitoring').then((module) => ({ default: module.FieldMonitoring })))
const Fields = lazy(() => import('./pages/Fields').then((module) => ({ default: module.Fields })))
const Intrusion = lazy(() => import('./pages/Intrusion').then((module) => ({ default: module.Intrusion })))
const Irrigation = lazy(() => import('./pages/Irrigation').then((module) => ({ default: module.Irrigation })))
const Jeevamrit = lazy(() => import('./pages/Jeevamrit').then((module) => ({ default: module.Jeevamrit })))
const Login = lazy(() => import('./pages/Login').then((module) => ({ default: module.Login })))
const Notifications = lazy(() => import('./pages/Notifications').then((module) => ({ default: module.Notifications })))
const Overview = lazy(() => import('./pages/Overview').then((module) => ({ default: module.Overview })))
const Production = lazy(() => import('./pages/Production').then((module) => ({ default: module.Production })))
const Recommendations = lazy(() => import('./pages/Recommendations').then((module) => ({ default: module.Recommendations })))
const Settings = lazy(() => import('./pages/Settings').then((module) => ({ default: module.Settings })))
const Soil = lazy(() => import('./pages/Soil').then((module) => ({ default: module.Soil })))
const Weather = lazy(() => import('./pages/Weather').then((module) => ({ default: module.Weather })))

export default function App() {
  const { user, ready } = useAuth()
  const location = useLocation()

  if (!ready) return <LoadingScreen />
  if (!user) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Login />
      </Suspense>
    )
  }

  const mode = modeForRole(user.role)
  if (isKnownPath(location.pathname) && !allowedPath(mode, location.pathname)) {
    return <Navigate to="/" replace />
  }

  return (
    <Suspense fallback={<LoadingScreen />}>
      <Shell>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/field-monitoring" element={<FieldMonitoring />} />
          <Route path="/irrigation" element={<Irrigation />} />
          <Route path="/crop-health" element={<CropHealth />} />
          <Route path="/intrusion" element={<Intrusion />} />
          <Route path="/weather" element={<Weather />} />
          <Route path="/fields" element={<Fields />} />
          <Route path="/recommendations" element={<Recommendations />} />
          <Route path="/crops" element={<Crops />} />
          <Route path="/production" element={<Production />} />
          <Route path="/soil" element={<Soil />} />
          <Route path="/field-identity" element={<FieldIdentity />} />
          <Route path="/jeevamrit" element={<Jeevamrit />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/activity" element={<ActivityLog />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </Suspense>
  )
}
