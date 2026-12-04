import type { ProviderApiType } from './types'

export type ModelBrandKey =
  | 'openai'
  | 'claude'
  | 'gemini'
  | 'deepseek'
  | 'qwen'
  | 'zhipu'
  | 'kimi'
  | 'grok'
  | 'meta'
  | 'mistral'
  | 'minimax'
  | 'doubao'
  | 'hunyuan'
  | 'stepfun'
  | 'yi'
  | 'cohere'
  | 'perplexity'
  | 'nvidia'
  | 'microsoft'
  | 'xiaomi'
  | 'siliconcloud'
  | 'openrouter'
  | 'ollama'
  | 'groq'
  | 'generic'

export interface ModelBrandHints {
  providerName?: string
  baseUrl?: string
  apiType?: ProviderApiType
}

const MODEL_FAMILY_MATCHERS: Array<[RegExp, ModelBrandKey]> = [
  [/deepseek/, 'deepseek'],
  [/claude|anthropic/, 'claude'],
  [/gemini|gemma/, 'gemini'],
  [/qwen|qwq/, 'qwen'],
  [/chatglm|\bglm[-_0-9]/, 'zhipu'],
  [/kimi|moonshot/, 'kimi'],
  [/grok/, 'grok'],
  [/llama/, 'meta'],
  [/mistral|mixtral|codestral|pixtral|ministral/, 'mistral'],
  [/minimax|\babab/, 'minimax'],
  [/doubao|(?:^|\/)seed[-_0-9]/, 'doubao'],
  [/hunyuan/, 'hunyuan'],
  [/stepfun|(?:^|\/)step[-_0-9]/, 'stepfun'],
  [/(?:^|\/)yi[-_0-9]|01-ai/, 'yi'],
  [/\bmimo\b|xiaomi[-_/]?mimo|mimo[-_0-9v]/, 'xiaomi'],
  [/\bcommand[-_]/, 'cohere'],
  [/\bsonar[-_]?|pplx/, 'perplexity'],
  [/nemotron/, 'nvidia'],
  [/(?:^|\/)phi[-_0-9]/, 'microsoft'],
  [/\bgpt[-_]?|chatgpt|openai|(?:^|[/:_-])o[134](?:$|[-_.])/, 'openai']
]

const PROVIDER_HINT_MATCHERS: Array<[RegExp, ModelBrandKey]> = [
  [/anthropic/, 'claude'],
  [/deepseek/, 'deepseek'],
  [/generativelanguage\.googleapis|gemini|google/, 'gemini'],
  [/dashscope|aliyun|qwen|tongyi/, 'qwen'],
  [/bigmodel|zhipu|chatglm/, 'zhipu'],
  [/moonshot|kimi/, 'kimi'],
  [/x\.ai|\bxai\b|grok/, 'grok'],
  [/volces|volcengine|doubao/, 'doubao'],
  [/hunyuan|lkeap/, 'hunyuan'],
  [/minimax/, 'minimax'],
  [/mistral/, 'mistral'],
  [/stepfun/, 'stepfun'],
  [/lingyiwanwu|01\.ai/, 'yi'],
  [/cohere/, 'cohere'],
  [/perplexity/, 'perplexity'],
  [/nvidia/, 'nvidia'],
  [/azure|microsoft/, 'microsoft'],
  [/xiaomi|xiaomimimo/, 'xiaomi'],
  [/siliconflow|siliconcloud/, 'siliconcloud'],
  [/openrouter/, 'openrouter'],
  [/ollama|:11434\b/, 'ollama'],
  [/\bgroq\b/, 'groq'],
  [/meta/, 'meta'],
  [/openai/, 'openai']
]

/** Infer the canonical model/provider brand icon key from a model id and optional
 * provider metadata (name, base URL, API type). Checks the model id first so
 * multi-model relays like `workbuddy-ai/deepseek-v4.1-flash-sg` resolve to DeepSeek. */
export function resolveModelBrand(model?: string, hints?: ModelBrandHints): ModelBrandKey {
  const normalizedModel = (model ?? '').trim().toLowerCase()
  if (normalizedModel) {
    for (const [pattern, brand] of MODEL_FAMILY_MATCHERS) {
      if (pattern.test(normalizedModel)) return brand
    }
  }

  const providerHaystack = `${hints?.providerName ?? ''} ${hints?.baseUrl ?? ''}`.trim().toLowerCase()
  if (providerHaystack) {
    for (const [pattern, brand] of PROVIDER_HINT_MATCHERS) {
      if (pattern.test(providerHaystack)) return brand
    }
  }

  if (hints?.apiType === 'anthropic') return 'claude'
  return 'generic'
}
