import { detectLanguageHeuristic, translateLanguageLabel } from '@shared/translate'
import type { AppLanguage, ProviderSettings, ReasoningMode } from '@shared/types'
import { streamChatMessages, type ProviderFetch } from '../ai/OpenAICompatibleClient'

export interface AiTranslateOptions {
  language?: AppLanguage
  reasoning?: ReasoningMode
  promptTemplate?: string
  onDelta?: (deltaText: string) => void
}

/** Translate text using the configured AI provider/model (supports OpenAI-compatible
 * and Anthropic endpoints) as a built-in parallel quick-translate service. */
export async function translateWithAi(
  text: string,
  from: string,
  to: string,
  provider: ProviderSettings,
  fetchImpl: ProviderFetch,
  signal: AbortSignal,
  options: AiTranslateOptions = {}
): Promise<{ text: string; detected?: string }> {
  const language = options.language ?? 'zh-CN'
  if (!provider.baseUrl?.trim() || !provider.model?.trim()) {
    throw new Error(
      language === 'zh-CN'
        ? '请先在 设置 → AI 与模型 中配置模型与接口'
        : 'Configure an AI provider and model in Settings → AI Models first'
    )
  }

  const targetLabel = translateLanguageLabel(to)
  const sourceHint = from !== 'auto' ? translateLanguageLabel(from) : ''
  const customTemplate = options.promptTemplate?.trim()
  const reasoning = options.reasoning ?? 'off'

  let systemPrompt = ''
  let userText = text

  if (customTemplate) {
    const fallbackFrom = language === 'zh-CN' ? '自动识别' : 'the source language'
    const interpolated = customTemplate
      .replaceAll('{{to}}', targetLabel)
      .replaceAll('{{from}}', sourceHint || fallbackFrom)
    if (interpolated.includes('{{text}}')) {
      systemPrompt = ''
      userText = interpolated.replaceAll('{{text}}', text)
    } else {
      systemPrompt = interpolated
      userText = text
    }
  } else {
    systemPrompt = [
      `You are a professional translator. Translate the user's text${sourceHint ? ` from ${sourceHint}` : ''} into ${targetLabel}.`,
      'Preserve line breaks, paragraph structure, tone, and technical terms.',
      'Return ONLY the translated text with no explanations, prefixes, or surrounding quotation marks.'
    ].join(' ')
  }

  const chunks: string[] = []
  await streamChatMessages(
    provider,
    [{ role: 'user', text: userText }],
    systemPrompt,
    signal,
    (delta) => {
      if (delta.content) {
        chunks.push(delta.content)
        options.onDelta?.(delta.content)
      }
    },
    reasoning,
    { fetcher: fetchImpl, maxRetries: 1 }
  )

  const translated = chunks.join('').trim()
  if (!translated) {
    throw new Error('AI translation returned empty result')
  }

  return {
    text: translated,
    detected: from === 'auto' ? detectLanguageHeuristic(text) : undefined
  }
}
