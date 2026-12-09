import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, tokenStore } from '../lib/api'
import type { LoginResponse, User } from '../lib/types'

interface AuthValue {
  user: User | null
  ready: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  can: (minimum: 'farmer' | 'technical_operator' | 'administrator') => boolean
}

const ranks = { farmer: 0, technical_operator: 1, administrator: 2 }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!tokenStore.get()) { setReady(true); return }
    api.get<User>('/api/auth/me').then(setUser).catch(() => tokenStore.clear()).finally(() => setReady(true))
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const result = await api.post<LoginResponse>('/api/auth/login', { email, password })
    tokenStore.set(result.token)
    setUser(result.user)
  }, [])

  const logout = useCallback(() => { tokenStore.clear(); setUser(null) }, [])

  const can = useCallback((minimum: keyof typeof ranks) => !!user && ranks[user.role] >= ranks[minimum], [user])

  const value = useMemo(() => ({ user, ready, login, logout, can }), [user, ready, login, logout, can])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is missing')
  return value
}
