import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Bell, Leaf, Menu, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { AdvisoryDrawer } from './AdvisoryDrawer'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { FARMER_GROUPS, FARMER_NAV, TECHNICIAN_GROUPS, TECHNICIAN_NAV } from '../lib/nav'
import { allowedPath, modeForRole } from '../lib/role'
import { Badge, SourceTag } from './ui'

export function Shell({ children }: { children: ReactNode }) {
  const { status, farms, fields, selectedFarm, setSelectedFarm, selectedField, setSelectedField, alerts, toasts, socketState } = useApp()
  const { user, logout } = useAuth()
  const mode = modeForRole(user?.role)
  const nav = mode === 'farmer' ? FARMER_NAV : TECHNICIAN_NAV
  const groups = mode === 'farmer' ? FARMER_GROUPS : TECHNICIAN_GROUPS
  const location = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [advisoryCount, setAdvisoryCount] = useState(0)
  const [bellOpen, setBellOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLDivElement>(null)
  const bellRef = useRef<HTMLDivElement>(null)
  const userMenuRef = useRef<HTMLDivElement>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const clearPendingQuestion = useCallback(() => setPendingQuestion(''), [])

  useEffect(() => { setMenuOpen(false); setBellOpen(false); setUserMenuOpen(false); setDrawerOpen(false); setPendingQuestion('') }, [location.pathname])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeMenu = (event: MediaQueryListEvent) => { if (event.matches) setMenuOpen(false) }
    if (desktop.matches) setMenuOpen(false)
    desktop.addEventListener('change', closeMenu)
    return () => desktop.removeEventListener('change', closeMenu)
  }, [])

  useEffect(() => {
    const onAsk = (event: Event) => {
      const question = (event as CustomEvent<{ question?: string }>).detail?.question
      if (!question) return
      setPendingQuestion(question)
      setDrawerOpen(true)
    }
    window.addEventListener('progeny:ask-advisor', onAsk)
    return () => window.removeEventListener('progeny:ask-advisor', onAsk)
  }, [])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (searchRef.current && !searchRef.current.contains(target)) setSearch('')
      if (bellRef.current && !bellRef.current.contains(target)) setBellOpen(false)
      if (userMenuRef.current && !userMenuRef.current.contains(target)) setUserMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenuOpen(false); setSearch(''); setBellOpen(false); setUserMenuOpen(false) }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const matches = useMemo(() => search.length > 1
    ? nav.filter((item) => item.label.toLowerCase().includes(search.toLowerCase())).slice(0, 6)
    : [], [search, nav])
  const current = nav.find((item) => item.path === location.pathname) ?? nav[0]

  const plcConnected = Object.values(status?.connections ?? {}).some((adapter: any) => adapter.connected)
  const hubConnected = socketState === 'CONNECTED'
  const linkLabel = status?.demo_mode ? 'SIMULATED' : plcConnected ? 'HARDWARE LINK' : hubConnected ? 'HUB LINK — NO PLC' : 'AWAITING CONFIGURATION'
  const linkIdle = status?.demo_mode || !plcConnected
  const unread = alerts.filter((alert) => alert.status === 'new').length

  return (
    <div className="app-shell">
      {status?.demo_mode && (
        <div className="demo-strip" role="region" aria-label="Demo status">
          <span className="badge bg-primary text-on-primary">DEMO MODE</span>
          <span>Simulated data only — no reading, pump state or hardware connection shown here is real.</span>
          <SourceTag source={status.source} />
        </div>
      )}

      <div className="flex min-h-screen">
        {menuOpen && <div className="fixed inset-0 z-40 bg-deep/45 lg:hidden" aria-hidden="true" onClick={() => setMenuOpen(false)} />}
        <aside aria-label="Primary navigation" className={`nav-rail fixed inset-y-0 left-0 z-50 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? 'translate-x-0 visible' : '-translate-x-full invisible pointer-events-none lg:visible lg:pointer-events-auto'}`}>
          <div className="nav-brand">
            <div className="flex items-center gap-2.5">
              <span className="nav-mark"><Leaf className="h-4 w-4" aria-hidden /></span>
              <div className="nav-brand-copy">
                <p className="text-[12px] font-bold tracking-[0.08em] text-ink">PROJECT PROGENY</p>
                <p className="text-[9px] uppercase tracking-[0.13em] text-muted">Field command</p>
              </div>
            </div>
            <button className="icon-btn lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></button>
          </div>
          <nav aria-label="Main navigation" className="nav-nav flex-1 overflow-y-auto">
            {groups.map((group) => (
              <div key={group} className="nav-group">
                <p className="nav-group-label">{group}</p>
                <ul className="space-y-0.5">
                  {nav.filter((item) => item.group === group).map((item) => (
                    <li key={item.path}>
                      <NavLink to={item.path} end={item.path === '/'} className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}>
                        <span className="nav-indicator"><item.icon className="h-4 w-4" aria-hidden /></span>
                        <span className="sr-only">{item.label}</span>
                        <span className="nav-label">{item.short}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="nav-foot">
            <p className="flex items-start gap-2"><Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" aria-hidden /> SENSE → TRANSMIT → ANALYSE → DECIDE → CONTROL</p>
            <p className="mt-2">The PLC retains final safety authority.</p>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="topbar sticky top-0 z-30">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-5">
              <button className="btn-outline px-2 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open navigation"><Menu className="h-4 w-4" /></button>

              <div className="context-chip hidden md:inline-flex"><span className="text-forest">{current.group}</span><span className="text-line">/</span><span className="text-ink">{current.label}</span></div>

              <div ref={searchRef} className="relative min-w-[160px] flex-1 md:max-w-[230px]">
                <label className="sr-only" htmlFor="global-search">Search modules</label>
                <Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-muted" aria-hidden />
                <input id="global-search" className="input search-input pl-10" placeholder="Search modules…" value={search} onChange={(event) => setSearch(event.target.value)}
                  role="combobox" aria-autocomplete="list" aria-expanded={matches.length > 0}
                  aria-controls={matches.length > 0 ? 'global-search-results' : undefined} />
                {matches.length > 0 && (
                  <ul id="global-search-results" role="listbox" aria-label="Matching modules" className="absolute left-0 top-11 z-50 w-full overflow-hidden rounded-2xl border border-line bg-card shadow-lg">
                    {matches.map((item) => <li key={item.path} role="presentation">
                      <button role="option" aria-selected={false} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs hover:bg-canvas" onClick={() => { navigate(item.path); setSearch('') }}>
                        <item.icon className="h-3.5 w-3.5 text-forest" aria-hidden /> {item.label}
                      </button>
                    </li>)}
                  </ul>
                )}
              </div>

              <label className="hidden sm:block">
                <span className="sr-only">Selected farm</span>
                <select className="input max-w-40" value={selectedFarm} onChange={(event) => setSelectedFarm(event.target.value)}>
                  {farms.length === 0 && <option value="">No farm</option>}
                  {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
                </select>
              </label>
              <label className="hidden lg:block">
                <span className="sr-only">Selected field</span>
                <select className="input max-w-40" value={selectedField} onChange={(event) => setSelectedField(event.target.value)}>
                  {fields.length === 0 && <option value="">No field</option>}
                  {fields.map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
                </select>
              </label>

              <div className="ml-auto flex items-center gap-2">
                <span className={`status-lamp hidden sm:inline-flex ${linkIdle ? 'is-idle' : ''}`}
                  title="Hub connection state. Demo mode never counts as a physical connection.">
                  <ShieldCheck className="h-3 w-3" aria-hidden />
                  {linkLabel}
                </span>
                <div ref={bellRef} className="relative">
                  <button className="icon-btn relative" onClick={() => setBellOpen(!bellOpen)} aria-label={`Notifications, ${unread} unread`} aria-expanded={bellOpen}>
                    <Bell className="h-4 w-4" /> {unread > 0 && <span className="rounded-full bg-danger px-1.5 text-[10px] text-white">{unread}</span>}
                  </button>
                  {bellOpen && (
                    <div className="absolute right-0 top-11 z-50 w-[320px] rounded-2xl border border-line bg-card p-3 shadow-lg">
                      <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Recent alerts</p><NavLink to="/notifications" className="text-link">View all</NavLink></div>
                      <ul className="max-h-72 space-y-2 overflow-y-auto">
                        {alerts.slice(0, 6).map((alert) => <li key={alert.id} className="rounded-2xl border border-line bg-canvas p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2"><span className="font-semibold">{alert.title}</span><Badge value={alert.severity} /></div>
                          <p className="mt-1 text-muted">{alert.message}</p>
                        </li>)}
                        {alerts.length === 0 && <li className="text-sm text-muted">No alerts.</li>}
                      </ul>
                    </div>
                  )}
                </div>
                <div ref={userMenuRef} className="relative">
                  <button className="flex items-center gap-2 rounded-2xl border border-line px-2 py-1 text-left"
                    onClick={() => setUserMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={userMenuOpen}>
                    <span className="grid h-7 w-7 place-items-center rounded bg-deep text-[11px] font-bold text-white">{(user?.name ?? 'U')[0]}</span>
                    <span className="hidden sm:block"><span className="block text-[11px] font-semibold">{user?.name}</span><span className="block text-[9px] capitalize text-muted">{user?.role?.replace('_', ' ')}</span></span>
                  </button>
                  <div role="menu" className={`absolute right-0 top-11 z-50 w-44 rounded-2xl border border-line bg-card p-1.5 shadow-lg transition ${userMenuOpen ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'}`}>
                    {allowedPath(mode, '/settings') && (
                      <NavLink role="menuitem" to="/settings" className="block rounded-2xl px-3 py-2 text-xs hover:bg-canvas" onClick={() => setUserMenuOpen(false)}>Settings</NavLink>
                    )}
                    <button role="menuitem" className="block w-full rounded-2xl px-3 py-2 text-left text-xs text-error-strong hover:bg-danger/5" onClick={() => { setUserMenuOpen(false); logout() }}>Sign out</button>
                  </div>
                </div>
              </div>
            </div>
          </header>

          <div className="mx-auto flex max-w-[1320px] items-start">
            <main className="min-w-0 flex-1 p-3 sm:p-5 lg:p-6">{children}</main>
            <button
              className={`advisory-fab ${menuOpen ? 'pointer-events-none opacity-0' : ''}`}
              onClick={() => setDrawerOpen(true)}
              aria-label={`Open advisory and help panel, ${advisoryCount} ranked items`}
            >
              <Sparkles className="h-5 w-5" aria-hidden />
              {advisoryCount > 0 && <span className="advisory-fab__count">{advisoryCount}</span>}
            </button>
            <AdvisoryDrawer
              open={drawerOpen}
              mode={mode}
              onClose={closeDrawer}
              onCountChange={setAdvisoryCount}
              pendingQuestion={pendingQuestion}
              onQuestionHandled={clearPendingQuestion}
            />
          </div>
        </div>
      </div>

      <div className="fixed bottom-4 right-4 z-[70] flex w-80 flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`rounded-2xl border bg-card p-3 text-xs shadow-lg ${toast.tone === 'error' ? 'border-danger bg-error-container text-on-error-container' : toast.tone === 'success' ? 'border-forest' : 'border-line'}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  )
}
