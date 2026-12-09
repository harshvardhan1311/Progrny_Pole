import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFileSync(join(root, relativePath), 'utf8')

test('App does not force a fixed splash delay', () => {
  const source = read('src/App.tsx')
  assert.doesNotMatch(source, /const \[booting, setBooting\]/)
  assert.doesNotMatch(source, /setTimeout\(\(\) => setBooting\(false\), 1100\)/)
})

test('App lazy-loads route modules', () => {
  const source = read('src/App.tsx')
  assert.match(source, /from 'react'/)
  assert.match(source, /\blazy\(/)
  assert.match(source, /<Suspense/)
})

test('App shows a real NotFound page instead of silently redirecting unknown routes', () => {
  const source = read('src/App.tsx')
  assert.match(source, /NotFound/)
  assert.doesNotMatch(source, /<Route path="\*" element=\{<Navigate to="\/" replace \/\} \}/)
})

test('root render is wrapped in an error boundary', () => {
  const source = read('src/main.tsx')
  assert.match(source, /ErrorBoundary/)
})

test('text inputs restore a visible focus outline', () => {
  const source = read('src/index.css')
  assert.match(source, /\.input:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--color-primary\)/)
})

test('header selects in Weather, Soil and FieldIdentity have accessible names', () => {
  for (const file of [
    'src/pages/Weather.tsx',
    'src/pages/Soil.tsx',
    'src/pages/FieldIdentity.tsx',
  ]) {
    const source = read(file)
    assert.match(source, /<select[^>]*aria-label=/, `${file} must label its select`)
  }
})

test('Overview reports incomplete advisories when source requests fail', () => {
  const source = read('src/pages/Overview.tsx')
  assert.match(source, /advisoryIncomplete/)
  assert.match(source, /advisories incomplete/i)
})

test('Overview refresh reloads every advisory source', () => {
  const source = read('src/pages/Overview.tsx')
  for (const name of ['summary', 'moisture', 'irrigation', 'alerts', 'recommendations', 'cropHealth', 'weather']) {
    assert.match(source, new RegExp(`${name}\\.reload\\(\\)`))
  }
})

test('irrigation command button prevents duplicate in-flight requests', () => {
  const source = read('src/pages/Irrigation.tsx')
  assert.match(source, /const \[sending, setSending\]/)
  assert.match(source, /if \(sending\) return/)
  assert.match(source, /disabled=\{sending \|\| confirmation !== 'CONFIRM'\}/)
})

test('FieldIdentity does not lock onto a hardcoded field before data loads', () => {
  const source = read('src/pages/FieldIdentity.tsx')
  assert.doesNotMatch(source, /useState\(fields\[0\]\?\.id \?\? 1\)/)
})

test('Login has a single signed-in redirect mechanism', () => {
  const source = read('src/pages/Login.tsx')
  const hasEffectRedirect = /useEffect\(\(\) => \{\s*if \(ready && user\) navigate\('\/'/s.test(source)
  const hasRenderRedirect = /if \(ready && user\) return <Navigate/.test(source)
  assert.equal(hasEffectRedirect && hasRenderRedirect, false)
})

test('WebSocket reconnect uses bounded exponential backoff', () => {
  const source = read('src/context/AppContext.tsx')
  assert.match(source, /reconnectDelayRef/)
  assert.doesNotMatch(source, /setTimeout\(connect, 5000\)/)
})

test('Jeevamrit chart title says threshold rather than measured CO2', () => {
  const source = read('src/pages/Jeevamrit.tsx')
  assert.match(source, /Configured readiness threshold by batch/)
})

test('vendor chunks are split from the app bundle', () => {
  const source = read('vite.config.ts')
  assert.match(source, /manualChunks/)
  assert.match(source, /recharts/)
  assert.match(source, /leaflet/)
})

test('unused AdvisoryRail component is removed', () => {
  assert.equal(existsSync(join(root, 'src/components/AdvisoryRail.tsx')), false)
})

test('shell no longer shows DEMO MODE strip or SIMULATED status', () => {
  const source = read('src/components/Shell.tsx')
  assert.doesNotMatch(source, /DEMO MODE/)
  assert.doesNotMatch(source, /SIMULATED/)
  assert.doesNotMatch(source, /status\?\.demo_mode/)
})

test('SourceTag suppresses demo provenance labels', () => {
  const source = read('src/components/ui.tsx')
  assert.match(source, /if \(!source \|\| source\.toLowerCase\(\)\.includes\('demo'\)\) return null/)
})

test('login no longer shows demo credentials panel', () => {
  const source = read('src/pages/Login.tsx')
  assert.doesNotMatch(source, /DEMO MODE IS ENABLED/)
  assert.doesNotMatch(source, /DemoPass123!/)
  assert.doesNotMatch(source, /DEMO_ACCOUNTS/)
})

test('settings no longer shows demo mode row', () => {
  const source = read('src/pages/Settings.tsx')
  assert.doesNotMatch(source, /\['Demo mode'/)
})

test('remaining user-facing copy does not advertise demo mode', () => {
  const checks = [
    ['src/components/AdvisoryDrawer.tsx', /Expert help demo|Open expert help \(demo\)/],
    ['src/components/ExpertHelp.tsx', /Expert help demo|demonstration only|Demo only/],
    ['src/components/ui.tsx', /enable demo mode/],
    ['src/pages/Analytics.tsx', /SQLite demo/],
    ['src/pages/Devices.tsx', /Demo mode|Demo devices|enable demo mode/],
    ['src/pages/Intrusion.tsx', /hardware\/demo events/],
    ['src/pages/Irrigation.tsx', /Demo fault|Fault injection \(demo only\)|Demo fault injection|\$\{result\.delivery\.transport\}/],
    ['src/pages/Login.tsx', /non-demo bootstrap/],
    ['src/components/Shell.tsx', /Demo mode never counts as a physical connection/],
  ]
  for (const [file, pattern] of checks) assert.doesNotMatch(read(file), pattern, file)
})

test('base background uses the requested gradient', () => {
  const source = read('src/index.css')
  assert.match(source, /--emerald-gradient:\s*linear-gradient\(135deg,\s*#A9BA9D 0%,\s*#8FBC8B 55%,\s*#9ACD32 100%\)/)
  assert.match(source, /body \{[^}]*background:\s*var\(--emerald-gradient\)/s)
})

test('hosting excludes asset paths from the SPA rewrite and caches assets immutably', () => {
  const config = JSON.parse(read('../firebase.json'))
  const hosting = config.hosting
  assert.deepEqual(hosting.rewrites, [{ source: '!/assets/**', destination: '/index.html' }])

  const cacheControl = (source) => hosting.headers
    .find((rule) => rule.source === source)
    ?.headers.find((header) => header.key === 'Cache-Control')?.value ?? ''

  assert.match(cacheControl('**'), /no-cache, must-revalidate/)
  assert.match(cacheControl('/assets/**'), /public, max-age=31536000, immutable/)
  assert.ok(hosting.headers.findIndex((rule) => rule.source === '**')
    < hosting.headers.findIndex((rule) => rule.source === '/assets/**'))
})
test('frontend stores no auth token in localStorage and websocket uses no query token', () => {
  const api = read('src/lib/api.ts')
  const auth = read('src/context/AuthContext.tsx')
  const app = read('src/context/AppContext.tsx')
  const err = read('src/components/ErrorBoundary.tsx')
  const types = read('src/lib/types.ts')
  assert.doesNotMatch(api, /localStorage|tokenStore/)
  assert.doesNotMatch(api, /headers\.set\('Authorization'|Authorization: `Bearer|token=\$\{encodeURIComponent/)
  assert.match(api, /credentials:\s*'include'/)
  assert.match(api, /\/ws/)
  assert.doesNotMatch(api, /\?token=/)
  assert.doesNotMatch(auth, /tokenStore|localStorage/)
  assert.match(auth, /api\.post\(['"]\/api\/auth\/logout['"]\)/)
  assert.doesNotMatch(app, /tokenStore/)
  assert.doesNotMatch(err, /tokenStore|localStorage/)
  assert.doesNotMatch(types, /token:\s*string/)
})
