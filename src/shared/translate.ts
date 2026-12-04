/** Quick-translate language table and per-service code mapping.
 * Codes are the app's canonical ids; each service gets its own mapper. */

export interface TranslateLanguage {
  code: string
  /** Native name — renders correctly in both UI languages. */
  label: string
  /** 'auto' only appears in the source dropdown. */
  auto?: boolean
}

/** All built-in quick-translate service ids (runtime mirror of the
 * TranslateServiceId union in types.ts — keep in sync). */
export const TRANSLATE_SERVICE_IDS = [
  'microsoft',
  'iciba',
  'icibaDict',
  'youdaoDict',
  'tencent',
  'yandex',
  'deeplx',
  'ai'
] as const

/** Default prompt template for the built-in AI translation service.
 * Supports {{to}}, {{from}}, and {{text}} placeholders. */
export const DEFAULT_AI_TRANSLATE_PROMPT =
  "You are a professional translator. Translate the user's text into {{to}}. Preserve line breaks, paragraph structure, tone, and technical terms. Return ONLY the translated text with no explanations, prefixes, or surrounding quotation marks.\n\n{{text}}"

export const TRANSLATE_LANGUAGES: TranslateLanguage[] = [
  { code: 'auto', label: 'Auto', auto: true },
  { code: 'zh', label: '中文（简体）' },
  { code: 'zh-tw', label: '中文（繁體）' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ru', label: 'Русский' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Português' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'pl', label: 'Polski' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'sv', label: 'Svenska' },
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'th', label: 'ไทย' },
  { code: 'ar', label: 'العربية' }
]

export function translateLanguageLabel(code: string): string {
  return TRANSLATE_LANGUAGES.find((lang) => lang.code === code)?.label ?? code
}

/** A "single word" gets the dictionary card in addition to translations:
 * no whitespace, ≤ 40 chars, at least one letter (any script). */
export function isSingleWord(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 40 || /\s/.test(trimmed)) return false
  return /\p{L}/u.test(trimmed)
}

function countMatches(sample: string, pattern: RegExp): number {
  return sample.match(pattern)?.length ?? 0
}

/** Weighted dominant-script detection for quick-translate auto language routing
 * and the "识别为" chip when no upstream service reports a detected language. */
export function detectLanguageHeuristic(text: string): string {
  const sample = text.slice(0, 1200)
  const kana = countMatches(sample, /[\u3040-\u309f\u30a0-\u30ff]/g)
  const hangul = countMatches(sample, /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g)
  const han = countMatches(sample, /[\u4e00-\u9fff\u3400-\u4dbf]/g)
  const cyrillic = countMatches(sample, /[\u0400-\u04ff]/g)
  const arabic = countMatches(sample, /[\u0600-\u06ff]/g)
  const thai = countMatches(sample, /[\u0e00-\u0e7f]/g)
  const latin = countMatches(sample, /[A-Za-z\u00c0-\u024f]/g)

  const CJK_WEIGHT = 2.5
  const jaScore = kana > 0 && (kana >= 2 || kana / Math.max(1, kana + han) >= 0.15) ? (kana + han) * CJK_WEIGHT : 0
  const koScore = hangul > 0 && (hangul >= 2 || han === 0 || hangul >= han) ? (hangul + han * 0.5) * CJK_WEIGHT : 0
  const zhScore = han > 0 && !(han === 1 && latin >= 6) ? han * CJK_WEIGHT : 0

  const candidates: Array<[string, number]> = [
    ['ja', jaScore],
    ['ko', koScore],
    ['zh', zhScore],
    ['ru', cyrillic],
    ['ar', arabic],
    ['th', thai],
    ['en', latin]
  ]

  let bestCode = 'en'
  let bestScore = 0
  for (const [code, score] of candidates) {
    if (score > bestScore) {
      bestScore = score
      bestCode = code
    }
  }
  return bestCode
}

/**
 * Automatically resolve target language when source is 'auto':
 * - When input is Chinese, target switches to English ('en').
 * - When input is English or non-Chinese and target matches source, target switches to Chinese ('zh').
 * Explicit foreign target selections (e.g. 'ja') are preserved unless the input matches that target.
 */
export function getAutoTargetLanguage(text: string, currentFrom: string, currentTo: string): string {
  if (currentFrom !== 'auto' || !text.trim()) return currentTo
  const detected = detectLanguageHeuristic(text)
  const isZhDetected = detected === 'zh' || detected === 'zh-tw'
  const isZhTarget = currentTo === 'zh' || currentTo === 'zh-tw'

  if (isZhDetected && isZhTarget) {
    return 'en'
  }
  if (!isZhDetected && (currentTo === 'en' || currentTo === detected)) {
    return 'zh'
  }
  return currentTo
}


/** Microsoft Translator: zh-Hans / zh-Hant, others pass through. */
export function microsoftLanguageCode(code: string): string {
  if (code === 'zh') return 'zh-Hans'
  if (code === 'zh-tw') return 'zh-Hant'
  return code
}

/** iciba batch API codes; traditional Chinese is 'cht'. */
export function icibaLanguageCode(code: string): string {
  return code === 'zh-tw' ? 'cht' : code
}

/** DeepLX/DeepL style: uppercase; DeepL free has no traditional-Chinese
 * target, so zh-tw degrades to ZH. */
export function deeplxLanguageCode(code: string): string {
  if (code === 'zh-tw') return 'ZH'
  return code.toUpperCase()
}

/** Tencent Transmart / Yandex use ISO 639-1 short codes. Neither converts
 * traditional Chinese natively (Tencent zh-TW echoes simplified, Yandex maps
 * to zh), so zh-tw degrades to zh for both. */
export function tencentLanguageCode(code: string): string {
  return code === 'zh-tw' ? 'zh' : code
}

export function yandexLanguageCode(code: string): string {
  return code === 'zh-tw' ? 'zh' : code
}
