import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  resolveProxy: vi.fn<(url: string) => Promise<string>>(),
  setProxy: vi.fn<() => Promise<void>>(),
  setGlobalDispatcher: vi.fn(),
  createdProxyAgents: [] as Array<{ uri: string }>,
  createdAgents: 0
}))

vi.mock('electron', () => ({
  session: {
    defaultSession: {
      resolveProxy: state.resolveProxy,
      setProxy: state.setProxy
    }
  }
}))

vi.mock('undici', () => {
  class MockProxyAgent {
    uri: string
    constructor(opts: string | { uri: string }) {
      const uri = typeof opts === 'string' ? opts : opts.uri
      // Mimic undici throwing on malformed URLs so invalid manual inputs still exercise fallback.
      new URL(uri)
      this.uri = uri
      state.createdProxyAgents.push({ uri })
    }
    async close(): Promise<void> {}
  }

  class MockAgent {
    constructor() {
      state.createdAgents += 1
    }
    async close(): Promise<void> {}
  }

  return {
    Agent: MockAgent,
    ProxyAgent: MockProxyAgent,
    setGlobalDispatcher: state.setGlobalDispatcher,
    fetch: vi.fn()
  }
})

import {
  applyProxy,
  forceRefreshSystemProxy,
  parseChromiumProxyResult,
  refreshSystemProxyIfNeeded,
  resetProxyStateForTest,
  resolveHttpEnvProxyUrl
} from './proxy'

describe('proxy', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
    state.resolveProxy.mockReset()
    state.setProxy.mockReset().mockResolvedValue(undefined)
    state.setGlobalDispatcher.mockReset()
    state.createdProxyAgents.length = 0
    state.createdAgents = 0
    resetProxyStateForTest()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('parses Chromium resolveProxy outputs across proxy schemes', () => {
    expect(parseChromiumProxyResult('PROXY 127.0.0.1:10808; DIRECT')).toBe('http://127.0.0.1:10808')
    expect(parseChromiumProxyResult('HTTPS proxy.example.com:8443')).toBe('https://proxy.example.com:8443')
    expect(parseChromiumProxyResult('DIRECT')).toBeNull()
    expect(parseChromiumProxyResult('SOCKS5 127.0.0.1:1080')).toBeNull()
    expect(parseChromiumProxyResult('')).toBeNull()
  })

  it('resolves HTTP/HTTPS environment proxy URLs and ignores non-HTTP schemes', () => {
    expect(resolveHttpEnvProxyUrl({ HTTPS_PROXY: 'http://127.0.0.1:7890' })).toBe('http://127.0.0.1:7890')
    expect(resolveHttpEnvProxyUrl({ ALL_PROXY: 'socks5://127.0.0.1:1080', http_proxy: 'http://127.0.0.1:8080' })).toBe(
      'http://127.0.0.1:8080'
    )
    expect(resolveHttpEnvProxyUrl({ ALL_PROXY: 'socks5://127.0.0.1:1080' })).toBeNull()
  })

  it('detects system proxy enabled after startup and respects 5s throttle unless forced', async () => {
    vi.stubEnv('HTTPS_PROXY', '')
    vi.stubEnv('HTTP_PROXY', '')
    vi.stubEnv('https_proxy', '')
    vi.stubEnv('http_proxy', '')
    vi.stubEnv('ALL_PROXY', '')
    vi.stubEnv('all_proxy', '')

    // App boots while system proxy is disabled -> direct dispatcher applied.
    state.resolveProxy.mockResolvedValue('DIRECT')
    await applyProxy('')
    expect(state.setGlobalDispatcher).toHaveBeenCalledTimes(1)
    expect(state.createdAgents).toBe(1)

    // System proxy turns on within 5s window -> throttled refresh skips check.
    state.resolveProxy.mockResolvedValue('PROXY 127.0.0.1:10808')
    expect(await refreshSystemProxyIfNeeded('', 'https://tts.dportfolio.cc.cd/v1/audio/speech')).toBe(false)
    expect(state.setGlobalDispatcher).toHaveBeenCalledTimes(1)

    // After 5s window passes -> refresh swaps global dispatcher to the new ProxyAgent.
    vi.advanceTimersByTime(5_100)
    expect(await refreshSystemProxyIfNeeded('', 'https://tts.dportfolio.cc.cd/v1/audio/speech')).toBe(true)
    expect(state.setGlobalDispatcher).toHaveBeenCalledTimes(2)
    expect(state.createdProxyAgents).toEqual([{ uri: 'http://127.0.0.1:10808' }])

    // Same proxy returned again -> no redundant dispatcher replacement.
    vi.advanceTimersByTime(5_100)
    expect(await refreshSystemProxyIfNeeded('', 'https://tts.dportfolio.cc.cd/v1/audio/speech')).toBe(false)

    // Proxy port changes and forceRefreshSystemProxy bypasses the 5s throttle immediately.
    state.resolveProxy.mockResolvedValue('PROXY 127.0.0.1:7897')
    expect(await forceRefreshSystemProxy('', 'https://tts.dportfolio.cc.cd/v1/audio/speech')).toBe(true)
    expect(state.createdProxyAgents[1]).toEqual({ uri: 'http://127.0.0.1:7897' })
  })

  it('skips system proxy refresh when manual proxy is configured', async () => {
    state.resolveProxy.mockResolvedValue('PROXY 127.0.0.1:10808')
    expect(await refreshSystemProxyIfNeeded('http://127.0.0.1:7890')).toBe(false)
    expect(await forceRefreshSystemProxy('http://127.0.0.1:7890')).toBe(false)
    expect(state.resolveProxy).not.toHaveBeenCalled()
  })
})
