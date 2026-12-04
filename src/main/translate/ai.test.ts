import { describe, expect, it, vi } from 'vitest'
import type { ProviderSettings } from '@shared/types'
import type { ProviderFetch } from '../ai/OpenAICompatibleClient'
import { translateWithAi } from './ai'

const baseProvider: ProviderSettings = {
  apiType: 'openai',
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o-mini',
  temperature: 1,
  reasoning: 'on'
}

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: {"choices":[{"delta":{"content":${JSON.stringify(chunk)}}}]}\n\n`))
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    }
  })
  return new Response(stream, { status: 200 })
}

describe('translateWithAi', () => {
  it('assembles streamed chunks, emits onDelta in order, and sends reasoning-off flags by default', async () => {
    let capturedBody = ''
    const streamed: string[] = []
    const fetchImpl: ProviderFetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '')
      return makeSseResponse(['你好，', '世界！'])
    }

    const res = await translateWithAi('Hello, world!', 'auto', 'zh', baseProvider, fetchImpl, AbortSignal.timeout(5000), {
      language: 'zh-CN',
      onDelta: (delta) => streamed.push(delta)
    })

    expect(res).toEqual({ text: '你好，世界！', detected: 'en' })
    expect(streamed).toEqual(['你好，', '世界！'])
    const parsed = JSON.parse(capturedBody)
    expect(parsed.model).toBe('gpt-4o-mini')
    expect(parsed.reasoning_effort).toBe('none')
    expect(parsed.thinking).toEqual({ type: 'disabled' })
    expect(parsed.enable_thinking).toBe(false)
    expect(parsed.messages[0].role).toBe('system')
    expect(parsed.messages[0].content).toContain('中文（简体）')
    expect(parsed.messages[1]).toEqual({ role: 'user', content: 'Hello, world!' })
  })

  it('forwards configured reasoning effort and {{text}} custom prompt templates', async () => {
    let capturedBody = ''
    const fetchImpl: ProviderFetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '')
      return makeSseResponse(['Hola mundo'])
    }

    const res = await translateWithAi('Hello world', 'en', 'es', baseProvider, fetchImpl, AbortSignal.timeout(5000), {
      language: 'en',
      reasoning: 'high',
      promptTemplate: 'From {{from}} to {{to}}:\n{{text}}'
    })

    expect(res).toEqual({ text: 'Hola mundo', detected: undefined })
    const parsed = JSON.parse(capturedBody)
    expect(parsed.reasoning_effort).toBe('high')
    expect(parsed.messages[0]).toEqual({ role: 'system', content: '' })
    expect(parsed.messages[1]).toEqual({ role: 'user', content: 'From English to Español:\nHello world' })
  })

  it('uses custom prompt without {{text}} as system prompt', async () => {
    let capturedBody = ''
    const fetchImpl: ProviderFetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '')
      return makeSseResponse(['世界，你好'])
    }

    await translateWithAi('Hello', 'auto', 'zh', baseProvider, fetchImpl, AbortSignal.timeout(5000), {
      language: 'zh-CN',
      promptTemplate: '简洁信达雅地翻译为 {{to}}（源语言：{{from}}）'
    })

    const parsed = JSON.parse(capturedBody)
    expect(parsed.messages[0]).toEqual({ role: 'system', content: '简洁信达雅地翻译为 中文（简体）（源语言：自动识别）' })
    expect(parsed.messages[1]).toEqual({ role: 'user', content: 'Hello' })
  })

  it('omits detected language when source language is explicitly selected', async () => {
    const fetchImpl: ProviderFetch = async () => makeSseResponse(['Hello'])
    const res = await translateWithAi('你好', 'zh', 'en', baseProvider, fetchImpl, AbortSignal.timeout(5000), {
      language: 'en'
    })
    expect(res).toEqual({ text: 'Hello', detected: undefined })
  })

  it('throws clear localized errors when provider or model is missing', async () => {
    const fetchImpl: ProviderFetch = vi.fn()
    await expect(
      translateWithAi('hello', 'auto', 'zh', { ...baseProvider, model: '' }, fetchImpl, AbortSignal.timeout(5000), {
        language: 'zh-CN'
      })
    ).rejects.toThrow('请先在 设置 → AI 与模型 中配置模型与接口')

    await expect(
      translateWithAi('hello', 'auto', 'zh', { ...baseProvider, baseUrl: '' }, fetchImpl, AbortSignal.timeout(5000), {
        language: 'en'
      })
    ).rejects.toThrow('Configure an AI provider and model in Settings → AI Models first')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('throws when the model stream returns empty content', async () => {
    const fetchImpl: ProviderFetch = async () => makeSseResponse(['   '])
    await expect(
      translateWithAi('hello', 'auto', 'zh', baseProvider, fetchImpl, AbortSignal.timeout(5000))
    ).rejects.toThrow('AI translation returned empty result')
  })
})
