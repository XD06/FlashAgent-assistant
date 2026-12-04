import { session } from 'electron'
import { Agent, ProxyAgent, setGlobalDispatcher, fetch as undiciFetch } from 'undici'

export interface ProxyTestResult {
  ok: boolean
  latencyMs?: number
  /** Which route the test went through: manual proxy, system proxy or direct. */
  via: 'manual' | 'system' | 'direct'
  error?: string
}

const DEFAULT_PROXY_PROBE_URL = 'https://example.com/'
const SYSTEM_PROXY_REFRESH_MS = 5_000

/** Parse Chromium's `session.resolveProxy` string (e.g. "PROXY 127.0.0.1:10808; DIRECT"
 * or "HTTPS proxy.local:443") into an HTTP/HTTPS proxy URL usable by undici ProxyAgent. */
export function parseChromiumProxyResult(resolved: string): string | null {
  const match = /\b(PROXY|HTTPS)\s+([^;\s]+)/i.exec(resolved)
  if (!match) return null
  const scheme = match[1].toUpperCase() === 'HTTPS' ? 'https' : 'http'
  return `${scheme}://${match[2]}`
}

/** Resolve an HTTP/HTTPS proxy URL from standard environment variables (undici
 * ProxyAgent only supports http/https proxy schemes). */
export function resolveHttpEnvProxyUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates = [
    env.HTTPS_PROXY,
    env.HTTP_PROXY,
    env.https_proxy,
    env.http_proxy,
    env.ALL_PROXY,
    env.all_proxy
  ]
  for (const candidate of candidates) {
    const trimmed = candidate?.trim()
    if (trimmed && /^https?:\/\//i.test(trimmed)) return trimmed
  }
  return null
}

/** Resolve the OS-level proxy for HTTPS traffic via Chromium's resolver.
 * Returns e.g. "http://127.0.0.1:10808" or null when the system is direct. */
async function resolveSystemProxy(targetUrl = DEFAULT_PROXY_PROBE_URL): Promise<string | null> {
  try {
    if (!session?.defaultSession?.resolveProxy) return null
    const resolved = await session.defaultSession.resolveProxy(targetUrl)
    return parseChromiumProxyResult(resolved)
  } catch {
    return null
  }
}

/** Get the effective proxy URL for child processes and external utilities.
 * Priority: manual proxy (from settings) > system proxy > parent process environment. */
export async function getEffectiveProxyUrl(manualProxyUrl?: string): Promise<string | null> {
  const manual = manualProxyUrl?.trim()
  if (manual) return manual
  const system = await resolveSystemProxy()
  if (system) return system
  const env =
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    process.env.https_proxy ||
    process.env.http_proxy ||
    process.env.ALL_PROXY ||
    process.env.all_proxy
  return env?.trim() || null
}


const AGENT_OPTIONS = {
  connections: 64,
  pipelining: 1,
  keepAliveTimeout: 30_000,
  connectTimeout: 15_000,
  headersTimeout: 30_000
}

let lastAppliedDispatcherKey: string | null = null
let lastSystemCheckAt = 0
let inflightSystemRefresh: Promise<boolean> | null = null

function applyUndiciDispatcher(uri: string | null): boolean {
  const trimmed = uri?.trim() || null
  const nextKey = trimmed ?? 'direct'
  if (nextKey === lastAppliedDispatcherKey) return false
  if (trimmed) {
    try {
      setGlobalDispatcher(new ProxyAgent({ uri: trimmed, ...AGENT_OPTIONS }))
      lastAppliedDispatcherKey = nextKey
      return true
    } catch {
      // The proxy input saves per keystroke, so half-typed values ("h") reach
      // here before they are valid URIs. Chromium tolerates bad rules; keep the
      // undici side consistent (direct) instead of leaving a stale dispatcher.
      if (lastAppliedDispatcherKey === 'direct') return false
    }
  }
  setGlobalDispatcher(new Agent(AGENT_OPTIONS))
  lastAppliedDispatcherKey = 'direct'
  return true
}

function runSystemRefresh(probeUrl?: string): Promise<boolean> {
  if (inflightSystemRefresh) return inflightSystemRefresh
  inflightSystemRefresh = (async () => {
    try {
      const target = probeUrl && /^https?:\/\//i.test(probeUrl) ? probeUrl : DEFAULT_PROXY_PROBE_URL
      let resolved = await resolveSystemProxy(target)
      if (!resolved && target !== DEFAULT_PROXY_PROBE_URL) {
        resolved = await resolveSystemProxy(DEFAULT_PROXY_PROBE_URL)
      }
      const effective = resolved ?? resolveHttpEnvProxyUrl()
      lastSystemCheckAt = Date.now()
      return applyUndiciDispatcher(effective)
    } finally {
      inflightSystemRefresh = null
    }
  })()
  return inflightSystemRefresh
}

/** Re-check the OS system proxy if enough time has elapsed (throttled at 5s),
 * updating undici's global dispatcher when the system proxy turns on/off or
 * switches ports after app startup. Returns true if the dispatcher changed. */
export async function refreshSystemProxyIfNeeded(manualProxyUrl?: string, probeUrl?: string): Promise<boolean> {
  if (manualProxyUrl?.trim()) return false
  if (lastAppliedDispatcherKey !== null && Date.now() - lastSystemCheckAt < SYSTEM_PROXY_REFRESH_MS) {
    return false
  }
  return runSystemRefresh(probeUrl)
}

/** Force an immediate system-proxy check (bypassing the 5s throttle), e.g. right
 * before retrying a failed transport request. Returns true if the dispatcher changed. */
export async function forceRefreshSystemProxy(manualProxyUrl?: string, probeUrl?: string): Promise<boolean> {
  if (manualProxyUrl?.trim()) return false
  return runSystemRefresh(probeUrl)
}

/** Reset module-level dispatcher cache for unit tests. */
export function resetProxyStateForTest(): void {
  lastAppliedDispatcherKey = null
  lastSystemCheckAt = 0
  inflightSystemRefresh = null
}

/** Apply the proxy chain: manual proxy > system proxy > direct.
 *
 * Chromium traffic (net.fetch: AI requests, web search) follows the manual
 * proxy via setProxy, or falls back to system mode. Node traffic (undici:
 * remote MCP servers, AI/TTS fetch) gets a matching global dispatcher, since
 * Node's fetch never reads system proxy settings on its own. */
export async function applyProxy(proxyUrl: string | undefined): Promise<void> {
  const manual = proxyUrl?.trim()
  if (manual) {
    await session.defaultSession.setProxy({ proxyRules: manual })
    applyUndiciDispatcher(manual)
    lastSystemCheckAt = Date.now()
    return
  }
  await session.defaultSession.setProxy({ mode: 'system' })
  const effective = (await resolveSystemProxy()) ?? resolveHttpEnvProxyUrl()
  applyUndiciDispatcher(effective)
  lastSystemCheckAt = Date.now()
}

/** Probe connectivity through the given (or effective) proxy using the same
 * generate_204 endpoint proxy tools use. Tests the raw input, so the user can
 * verify before saving takes effect elsewhere. */
export async function testProxy(proxyUrl: string): Promise<ProxyTestResult> {
  const manual = proxyUrl.trim()
  let via: ProxyTestResult['via'] = 'manual'
  let dispatcher: Agent | ProxyAgent
  try {
    if (manual) {
      dispatcher = new ProxyAgent(manual)
    } else {
      const system = await resolveSystemProxy()
      via = system ? 'system' : 'direct'
      dispatcher = system ? new ProxyAgent(system) : new Agent()
    }
  } catch (error) {
    return { ok: false, via, error: error instanceof Error ? error.message : String(error) }
  }
  const started = Date.now()
  try {
    const res = await undiciFetch('https://www.gstatic.com/generate_204', {
      dispatcher,
      signal: AbortSignal.timeout(8000)
    })
    if (res.status >= 400) return { ok: false, via, error: `HTTP ${res.status}` }
    return { ok: true, via, latencyMs: Date.now() - started }
  } catch (error) {
    const message = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error)
    return { ok: false, via, error: message }
  } finally {
    void dispatcher.close().catch(() => {})
  }
}
