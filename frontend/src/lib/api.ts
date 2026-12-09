function cleanBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  // Vite replaces import.meta.env.* at build time; an unconfigured production
  // build can otherwise end up with the literal text "undefined" in the URL.
  return trimmed === 'undefined' ? '' : trimmed
}

const BASE = cleanBaseUrl(
  String(
    import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? '' : 'http://localhost:8000'),
  ),
)

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export const tokenStore = {
  get: () => localStorage.getItem('progeny_token'),
  set: (token: string) => localStorage.setItem('progeny_token', token),
  clear: () => localStorage.removeItem('progeny_token'),
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers })
  } catch (error) {
    throw new ApiError(0, `Cannot reach the Progeny API. ${(error as Error).message}`)
  }
  if (!response.ok) {
    let detail = response.statusText
    try {
      const body = await response.json()
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch { /* non-JSON error body */ }
    throw new ApiError(response.status, detail)
  }
  if (response.status === 204) return undefined as T
  const contentType = response.headers.get('content-type') ?? ''
  return (contentType.includes('json') ? response.json() : response.text()) as Promise<T>
}

export const api = {
  get: <T = any>(path: string) => request<T>(path),
  post: <T = any>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: <T = any>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T = any>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  upload: <T = any>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
  download: async (path: string, filename: string) => {
    const token = tokenStore.get()
    const response = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token ?? ''}` } })
    if (!response.ok) throw new ApiError(response.status, 'Download failed')
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

export function socketUrl(): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = BASE || location.host
  return `${BASE ? protocol + '//' + host.replace(/^https?:/, '') : ''}/ws?token=${encodeURIComponent(tokenStore.get() ?? '')}`
}

export function mediaUrl(path?: string | null): string {
  if (!path) return ''
  const name = String(path).split(/[\\/]/).pop()
  return name ? `${BASE}/media/${encodeURIComponent(name)}` : ''
}
