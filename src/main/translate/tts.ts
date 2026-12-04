import type { ProviderFetch } from '../ai/OpenAICompatibleClient'
import type { TtsSettings } from '@shared/types'

/** Synthesize speech via an OpenAI-compatible /v1/audio/speech endpoint and
 * return an audio data URL the renderer can feed to an <audio> element.
 * Runs in the main process so it follows the app's proxy chain. */
const MIMO_API_ENDPOINT = 'https://api.xiaomimimo.com/v1/chat/completions'

export interface TtsFetchOptions {
  /** Optional fallback fetcher (e.g. Electron Chromium net.fetch) used when the
   * primary Node/undici transport fails with a socket/TLS reset. */
  fallbackFetch?: ProviderFetch
  /** Invoked before retrying a failed transport request (e.g. force-refresh system proxy). */
  onRetry?: () => Promise<void> | void
}

const RETRYABLE_TRANSPORT_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT'
])

const RETRYABLE_TRANSPORT_MSG_RE =
  /fetch failed|ECONNRESET|socket hang up|ERR_CONNECTION_RESET|ERR_PROXY_CONNECTION_FAILED/i

/** Format a fetch Error by unwrapping nested `cause` codes/messages so toasts
 * surface actionable network diagnostics (e.g. `fetch failed (ECONNRESET)`). */
export function describeFetchError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  let detail = ''
  let current: unknown = error
  for (let depth = 0; depth < 3 && current && typeof current === 'object'; depth++) {
    const next = (current as { cause?: unknown }).cause
    if (!next) break
    if (typeof next === 'object') {
      const code = (next as { code?: unknown }).code
      if (typeof code === 'string' && code.trim()) {
        detail = code.trim()
        break
      }
      const msg = (next as { message?: unknown }).message
      if (!detail && typeof msg === 'string' && msg.trim() && msg.trim() !== error.message) {
        detail = msg.trim()
      }
    } else if (!detail && typeof next === 'string' && next.trim()) {
      detail = next.trim()
    }
    current = next
  }
  if (detail && !error.message.includes(detail)) {
    return `${error.message} (${detail})`
  }
  return error.message
}

export function isRetryableTransportError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return false
  if (error && typeof error === 'object') {
    const name = (error as { name?: unknown }).name
    if (name === 'AbortError' || name === 'TimeoutError') return false
  }
  let current: unknown = error
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string' && RETRYABLE_TRANSPORT_CODES.has(code)) {
      return true
    }
    const msg = (current as { message?: unknown }).message
    if (typeof msg === 'string' && RETRYABLE_TRANSPORT_MSG_RE.test(msg)) {
      return true
    }
    current = (current as { cause?: unknown }).cause
  }
  return false
}

async function fetchWithTransportRetry(
  url: string,
  init: RequestInit,
  fetchImpl: ProviderFetch,
  signal: AbortSignal,
  options?: TtsFetchOptions
): Promise<Response> {
  try {
    return await fetchImpl(url, init)
  } catch (error) {
    if (!isRetryableTransportError(error, signal)) {
      const described = describeFetchError(error)
      if (error instanceof Error && described !== error.message) {
        throw new Error(described, { cause: error })
      }
      throw error
    }
    await options?.onRetry?.()
    if (signal.aborted) throw error
    const retryFetch = options?.fallbackFetch ?? fetchImpl
    try {
      return await retryFetch(url, init)
    } catch (retryError) {
      throw new Error(describeFetchError(retryError), { cause: retryError })
    }
  }
}

/** Construct director instructions for MiMo-V2.5-TTS.
 * LLM-based TTS models are highly sensitive to emotional and stylistic cues.
 * Using a standard news anchor/broadcaster persona with disciplined pacing
 * produces stable, articulate, standard enunciation without exaggerated drama
 * or theatrical mood swings. */
export function buildMimoDirectorPrompt(text: string, speed: number): string {
  const hasChinese = /[\u4e00-\u9fff]/.test(text)
  const hasEnglish = /[a-zA-Z]{2,}/.test(text)

  let base: string
  if (hasChinese && hasEnglish) {
    base =
      '你是一位专业双语播音员。请用标准普通话与纯正规范的英语端正朗读，字正腔圆，吐字清晰干脆，中英文衔接自然流畅，语调平稳沉稳，节奏均匀，避免夸张的情绪起伏与戏感。'
  } else if (hasChinese) {
    base =
      '你是一位专业新闻播音员。请用标准普通话规范朗读以下文本，字正腔圆，吐字清晰干脆，发音标准规范，语调平稳端正，从容中正，节奏均匀，停顿严谨得当，避免夸张的情绪起伏、叹气与戏剧性戏感。'
  } else {
    base =
      'You are a professional news anchor. Please deliver the speech with standard pronunciation, clear enunciation, and a steady, neutral, professional tone. Maintain an even, disciplined pace without exaggerated emotion or theatrical affectation.'
  }

  if (hasChinese || !hasEnglish) {
    if (speed >= 1.35) return `${base} 语速较快，节奏紧凑干脆。`
    if (speed >= 1.15) return `${base} 语速稍快，节奏明快利落。`
    if (speed <= 0.85) return `${base} 语速稍慢，从容平稳。`
  } else {
    if (speed >= 1.35) return `${base} Deliver at a brisk pace with crisp rhythm.`
    if (speed >= 1.15) return `${base} Deliver at a slightly faster, clear pace.`
    if (speed <= 0.85) return `${base} Deliver at a calm, deliberate pace.`
  }
  return base
}

export async function synthesizeMimoSpeech(
  text: string,
  tts: TtsSettings,
  fetchImpl: ProviderFetch,
  signal: AbortSignal,
  options?: TtsFetchOptions
): Promise<string> {
  const apiKey = tts.mimoApiKey?.trim()
  if (!apiKey) {
    throw new Error('请先在 设置 → 翻译 → 语音合成 中配置小米 MiMo API Key')
  }

  const model = tts.mimoModel?.trim() || 'mimo-v2.5-tts'
  const voice = tts.mimoVoice?.trim() || '冰糖'
  const speed = Math.min(2, Math.max(0.5, tts.speed || 1))
  const director = buildMimoDirectorPrompt(text, speed)

  const payload = {
    model,
    messages: [
      { role: 'user', content: director },
      { role: 'assistant', content: text.slice(0, 2000) }
    ],
    audio: {
      format: 'mp3',
      voice
    }
  }

  const res = await fetchWithTransportRetry(
    MIMO_API_ENDPOINT,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload),
      signal
    },
    fetchImpl,
    signal,
    options
  )

  if (res.status === 401) {
    throw new Error('小米 MiMo API Key 无效（401）')
  }
  if (res.status === 429) {
    throw new Error('小米 MiMo 请求限流或超频（429）')
  }
  if (!res.ok) {
    throw new Error(`小米 MiMo TTS ${res.status}`)
  }

  interface MimoResponse {
    choices?: Array<{
      message?: {
        audio?: {
          data?: string
        }
      }
    }>
  }

  const data = (await res.json()) as MimoResponse
  const b64 = data?.choices?.[0]?.message?.audio?.data
  if (typeof b64 !== 'string' || !b64) {
    throw new Error('小米 MiMo TTS: 未能获取音频数据')
  }

  return `data:audio/mpeg;base64,${b64}`
}

export async function synthesizeOpenAiSpeech(
  text: string,
  tts: TtsSettings,
  fetchImpl: ProviderFetch,
  signal: AbortSignal,
  options?: TtsFetchOptions
): Promise<string> {
  const endpoint = tts.endpoint.trim()
  if (!endpoint) throw new Error('TTS endpoint is not configured')

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  }
  try {
    const url = new URL(endpoint)
    headers['Origin'] = url.origin
    headers['Referer'] = `${url.origin}/`
  } catch {
    // Custom/relative endpoints fall through with standard headers
  }

  const res = await fetchWithTransportRetry(
    endpoint,
    {
      method: 'POST',
      headers,
      // pitch must be a string per the edge-tts bridge protocol; speed is a number.
      body: JSON.stringify({
        input: text.slice(0, 2000),
        voice: tts.voice || 'zh-CN-XiaoxiaoNeural',
        speed: Math.min(2, Math.max(0.5, tts.speed || 1)),
        pitch: String(Math.round(tts.pitch || 0)),
        style: 'general'
      }),
      signal
    },
    fetchImpl,
    signal,
    options
  )
  if (!res.ok) throw new Error(`TTS ${res.status}`)
  const buffer = Buffer.from(await res.arrayBuffer())
  if (!buffer.length) throw new Error('TTS: empty audio response')
  return `data:audio/mpeg;base64,${buffer.toString('base64')}`
}

/** Synthesize speech via configured TTS provider (OpenAI-compatible / Xiaomi MiMo)
 * and return an audio data URL the renderer can feed to an <audio> element.
 * Runs in the main process so it follows the app's proxy chain. */
export async function synthesizeSpeech(
  text: string,
  tts: TtsSettings,
  fetchImpl: ProviderFetch,
  signal: AbortSignal,
  options?: TtsFetchOptions
): Promise<string> {
  if (!text.trim()) throw new Error('TTS: empty text')
  if (tts.service === 'mimo') {
    return synthesizeMimoSpeech(text, tts, fetchImpl, signal, options)
  }
  return synthesizeOpenAiSpeech(text, tts, fetchImpl, signal, options)
}
