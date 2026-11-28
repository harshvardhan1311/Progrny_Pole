import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Shell } from './components/Shell'
import { LoadingScreen } from './components/LoadingScreen'
import { useAuth } from './context/AuthContext'
import { allowedPath, modeForRole } from './lib/role'
import { Analytics } from './pages/Analytics'
import { ActivityLog } from './pages/ActivityLog'
import { Crops } from './pages/Crops'
import { CropHealth } from './pages/CropHealth'
import { Devices } from './pages/Devices'
import { FieldIdentity } from './pages/FieldIdentity'
import { FieldMonitoring } from './pages/FieldMonitoring'
import { Fields } from './pages/Fields'
import { Intrusion } from './pages/Intrusion'
import { Irrigation } from './pages/Irrigation'
import { Jeevamrit } from './pages/Jeevamrit'
import { Login } from './pages/Login'
import { Notifications } from './pages/Notifications'
import { Overview } from './pages/Overview'
import { Production } from './pages/Production'
import { Recommendations } from './pages/Recommendations'
import { Settings } from './pages/Settings'
import { Soil } from './pages/Soil'
import { Weather } from './pages/Weather'

export default function App() {
  const { user, ready } = useAuth()
  const location = useLocation()
  const [booting, setBooting] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 1100)
    return () => window.clearTimeout(timer)
  }, [])

  if (!ready || booting) return <LoadingScreen />
  if (!user) return <Login />

  const mode = modeForRole(user.role)
  if (!allowedPath(mode, location.pathname)) return <Navigate to="/" replace />

  return (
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}
