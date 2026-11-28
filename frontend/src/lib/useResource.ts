import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from './api'

export function useResource<T = any>(path: string | null, deps: unknown[] = [], refreshMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(path))
  const [version, setVersion] = useState(0)
  const previousPath = useRef(path)

  const reload = useCallback(() => setVersion((value) => value + 1), [])

  // A new resource is a new result: stale data or errors must not carry over.
  // Refreshes of the same path keep the current data visible while loading.
  useEffect(() => {
    if (previousPath.current === path) return
    previousPath.current = path
    setData(null)
    setError(null)
  }, [path])

  useEffect(() => {
    if (!path) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    api.get<T>(path)
      .then((result) => { if (!cancelled) { setData(result); setError(null) } })
      .catch((err: ApiError) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version, ...deps])

  useEffect(() => {
    if (!refreshMs || !path) return
    const timer = window.setInterval(() => setVersion((value) => value + 1), refreshMs)
    return () => window.clearInterval(timer)
  }, [refreshMs, path])

  return { data, error, loading, reload }
}
