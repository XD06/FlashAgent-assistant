import { defaultPrimaryColor, defaultPrimaryColors, defaultProviderTemplate, defaultSettings } from './defaults'
import { normalizeHexColor } from './theme'
import { TRANSLATE_SERVICE_IDS } from './translate'
import type {
  ActionItem,
  ActionType,
  AppLanguage,
  AppSettings,
  ChatColorMode,
  ClipboardFallbackMode,
  ColorStyle,
  CommandShell,
  OcrEngineId,
  FilterMode,
  McpServerConfig,
  ProviderApiType,
  ProviderSettings,
  ProviderTemplate,
  ReasoningMode,
  SettingsPatch,
  ThemeMode,
  TranslateServiceConfig,
  TranslateServiceId,
  TranslateSettings,
  TtsSettings,
  TriggerMode
} from './types'

/** Resolve the provider an action (or request) should use, falling back to the active provider. */
export function resolveProvider(
  settings: Pick<AppSettings, 'provider' | 'providerTemplates'>,
  providerTemplateId?: string
): ProviderSettings {
  if (providerTemplateId) {
    const template = settings.providerTemplates.find((item) => item.id === providerTemplateId)
    if (template) return template.provider
  }
  return settings.provider
}

export function getResponseLanguageName(language: AppLanguage): string {
  return language === 'zh-CN' ? 'Simplified Chinese' : 'English'
}

export function buildAssistantSystemPrompt(settings: Pick<AppSettings, 'language'>): string {
  const language = getResponseLanguageName(settings.language)
  const today = new Date().toISOString().slice(0, 10)
  return `Always answer in ${language}. Match this response language even if the selected text or action prompt uses another language.\n\nCurrent date: ${today}. When the user asks about anything time-sensitive, treat this as the present and avoid baking outdated year markers into your reasoning.`
}

export function interpolatePrompt(
  template: string | undefined,
  selectedText: string,
  options: { language?: string } = {}
): string {
  const text = selectedText.trim()
  if (!template?.trim()) return text
  const preparedTemplate = template
    .replaceAll('{{language}}', options.language ?? 'the user interface language')
    .replaceAll('the user interface language', options.language ?? 'the user interface language')
  if (preparedTemplate.includes('{{text}}')) return preparedTemplate.replaceAll('{{text}}', text)
  return `${preparedTemplate.trim()}\n\n${text}`
}

export function buildSearchUrl(action: ActionItem, selectedText: string): string {
  const text = selectedText.trim()
  if (!text) return ''
  if (isDirectUrl(text)) return text

  const template = action.searchUrlTemplate || 'https://www.google.com/search?q={{query}}'
  return template.replaceAll('{{query}}', encodeURIComponent(text)).replaceAll('{{text}}', encodeURIComponent(text))
}

/** True for a bare web/mail URL the shell may open directly. Local file paths
 * are excluded on purpose: they are searched as text instead, so selected text
 * can never be handed to shell.openExternal (which executes paths on Windows). */
export function isDirectUrl(value: string): boolean {
  const text = value.trim()
  if (!text || /\s/.test(text)) return false
  return /^(?:https?|mailto):/i.test(text)
}

export function mergeSettings(current: AppSettings, patch: SettingsPatch): AppSettings {
  const {
    provider,
    providerTemplates,
    activeProviderTemplateId,
    shortcuts,
    actions,
    assistantPrompt: _removedAssistantPrompt,
    actionWindowOpacity: _removedActionWindowOpacity,
    showToolbarAppIcon: _removedShowToolbarAppIcon,
    ...rest
  } = patch as SettingsPatch & {
    assistantPrompt?: unknown
    actionWindowOpacity?: unknown
    showToolbarAppIcon?: unknown
  }
  const cleanCurrent = { ...current } as AppSettings & { showToolbarAppIcon?: unknown }
  delete cleanCurrent.showToolbarAppIcon
  let nextProviderTemplates = normalizeProviderTemplates(providerTemplates ?? current.providerTemplates, current.provider)
  const nextActiveProviderTemplateId = normalizeActiveProviderTemplateId(
    activeProviderTemplateId ?? current.activeProviderTemplateId,
    nextProviderTemplates
  )

  if (provider && providerTemplates === undefined && activeProviderTemplateId === undefined) {
    const activeTemplate = nextProviderTemplates.find((template) => template.id === nextActiveProviderTemplateId)
    const mergedProvider = normalizeProviderSettings({
      ...(activeTemplate?.provider ?? current.provider),
      ...provider
    })
    nextProviderTemplates = nextProviderTemplates.map((template) =>
      template.id === nextActiveProviderTemplateId ? { ...template, provider: mergedProvider } : template
    )
  }

  const selectedProviderTemplate =
    nextProviderTemplates.find((template) => template.id === nextActiveProviderTemplateId) ?? nextProviderTemplates[0]
  const nextProvider = normalizeProviderSettings(selectedProviderTemplate?.provider ?? current.provider)
  const nextPrimaryColorInput =
    'primaryColor' in rest && rest.primaryColor !== undefined ? rest.primaryColor : current.primaryColor
  return {
    ...cleanCurrent,
    ...rest,
    theme: normalizeThemeMode(rest.theme ?? current.theme),
    pureBlack: typeof (rest.pureBlack ?? current.pureBlack) === 'boolean' ? Boolean(rest.pureBlack ?? current.pureBlack) : false,
    primaryColor: normalizePrimaryColor(nextPrimaryColorInput),
    primaryColors: normalizePrimaryColors(rest.primaryColors ?? current.primaryColors),
    colorStyle: normalizeColorStyle(rest.colorStyle ?? current.colorStyle),
    chatColorMode: normalizeChatColorMode(rest.chatColorMode ?? current.chatColorMode),
    triggerMode: normalizeTriggerMode(rest.triggerMode ?? current.triggerMode),
    clipboardFallbackMode: normalizeClipboardFallbackMode(rest.clipboardFallbackMode ?? current.clipboardFallbackMode),
    filterMode: normalizeFilterMode(rest.filterMode ?? current.filterMode),
    commandShell: normalizeCommandShell(rest.commandShell ?? current.commandShell),
    ocrEngine: normalizeOcrEngine(rest.ocrEngine ?? current.ocrEngine),
    filterList: normalizeStringArray(rest.filterList ?? current.filterList),
    mcpServers: normalizeMcpServers(rest.mcpServers ?? current.mcpServers),
    disabledSkills: normalizeStringArray(rest.disabledSkills ?? current.disabledSkills),
    linkedSkillDirs: normalizeStringArray(rest.linkedSkillDirs ?? current.linkedSkillDirs),
    webSearchEnabled:
      typeof rest.webSearchEnabled === 'boolean' ? rest.webSearchEnabled : current.webSearchEnabled,
    actionWindowWidth: clampInt(rest.actionWindowWidth ?? current.actionWindowWidth, 320, 1600, defaultSettings.actionWindowWidth),
    actionWindowHeight: clampInt(rest.actionWindowHeight ?? current.actionWindowHeight, 240, 1200, defaultSettings.actionWindowHeight),
    chatWindowWidth: rest.chatWindowWidth != null ? clampInt(rest.chatWindowWidth, 360, 2000, 440) : current.chatWindowWidth,
    chatWindowHeight: rest.chatWindowHeight != null ? clampInt(rest.chatWindowHeight, 360, 2000, 580) : current.chatWindowHeight,
    fontFamily: typeof (rest.fontFamily ?? current.fontFamily) === 'string' ? (rest.fontFamily ?? current.fontFamily) : '',
    fontSize: clampInt(rest.fontSize ?? current.fontSize, 10, 28, defaultSettings.fontSize),
    contextWindowTokens: (() => {
      const raw = rest.contextWindowTokens ?? current.contextWindowTokens
      if (raw === 128_000) return defaultSettings.contextWindowTokens
      return clampInt(raw, 4000, 2_000_000, defaultSettings.contextWindowTokens)
    })(),
    smartAutoCompact:
      typeof (rest.smartAutoCompact ?? current.smartAutoCompact) === 'boolean'
        ? Boolean(rest.smartAutoCompact ?? current.smartAutoCompact)
        : defaultSettings.smartAutoCompact,
    autoLaunch: typeof (rest.autoLaunch ?? current.autoLaunch) === 'boolean' ? (rest.autoLaunch ?? current.autoLaunch) : false,
    provider: nextProvider,
    providerTemplates: nextProviderTemplates,
    activeProviderTemplateId: selectedProviderTemplate?.id ?? defaultProviderTemplate.id,
    shortcuts: {
      ...current.shortcuts,
      ...(shortcuts ?? {})
    },
    actions: normalizeActionItems(actions ?? current.actions),
    translate: normalizeTranslateSettings(rest.translate ?? current.translate),
    tts: normalizeTtsSettings(rest.tts ?? current.tts),
    vocabulary: {
      autoRecord:
        typeof (rest.vocabulary ?? current.vocabulary)?.autoRecord === 'boolean'
          ? (rest.vocabulary ?? current.vocabulary)!.autoRecord
          : defaultSettings.vocabulary.autoRecord
    }
  }
}

export function normalizeSettings(value: unknown): AppSettings {
  const partial = value && typeof value === 'object' ? (value as Partial<AppSettings>) : {}
  return mergeSettings(defaultSettings, partial)
}

function normalizeTriggerMode(mode: unknown): TriggerMode {
  return mode === 'shortcut' ? 'shortcut' : 'selected'
}

function normalizeClipboardFallbackMode(mode: unknown): ClipboardFallbackMode {
  if (mode === 'off' || mode === 'all') return mode
  return 'compat'
}

function normalizeThemeMode(mode: unknown): ThemeMode {
  if (mode === 'light' || mode === 'dark') return mode
  return 'system'
}

function normalizeColorStyle(style: unknown): ColorStyle {
  if (style === 'vivid' || style === 'tinted' || style === 'soft' || style === 'monochrome') return style
  return 'vivid'
}

function normalizeChatColorMode(mode: unknown): ChatColorMode {
  if (mode === 'semantic' || mode === 'theme' || mode === 'minimal') return mode
  return 'semantic'
}

function normalizePrimaryColor(value: unknown): string | null {
  if (value === null) return null
  return normalizeHexColor(value) ?? defaultPrimaryColor
}

function normalizePrimaryColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [...defaultPrimaryColors]
  if (value.length === 0) return []
  const seen = new Set<string>()
  for (const item of value) {
    const hex = normalizeHexColor(item)
    if (hex) seen.add(hex)
  }
  return seen.size > 0 ? [...seen] : [...defaultPrimaryColors]
}

function normalizeFilterMode(mode: unknown): FilterMode {
  return mode === 'whitelist' || mode === 'blacklist' ? mode : 'default'
}

function normalizeCommandShell(shell: unknown): CommandShell {
  return shell === 'gitbash' || shell === 'pwsh' || shell === 'powershell' || shell === 'cmd' ? shell : 'auto'
}

function normalizeOcrEngine(engine: unknown): OcrEngineId {
  return engine === 'paddle' ? 'paddle' : 'system'
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

// A corrupted settings.json must not take the app down: every consumer of
// mcpServers assumes a well-formed array (`.filter`, `.map` at boot), so
// invalid entries are dropped here instead of crashing later.
function normalizeMcpServers(value: unknown): McpServerConfig[] {
  if (!Array.isArray(value)) return []
  const result: McpServerConfig[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const candidate = raw as Partial<McpServerConfig>
    if (typeof candidate.id !== 'string' || !candidate.id.trim()) continue
    result.push({
      id: candidate.id,
      name: typeof candidate.name === 'string' ? candidate.name : candidate.id,
      transport: candidate.transport === 'http' ? 'http' : 'stdio',
      command: typeof candidate.command === 'string' ? candidate.command : undefined,
      env: typeof candidate.env === 'string' ? candidate.env : undefined,
      url: typeof candidate.url === 'string' ? candidate.url : undefined,
      enabled: candidate.enabled === true
    })
  }
  return result
}

function normalizeProviderApiType(type: unknown): ProviderApiType {
  return type === 'anthropic' ? 'anthropic' : 'openai'
}

function normalizeProviderSettings(provider: Partial<ProviderSettings> | ProviderSettings): ProviderSettings {
  const temperature = typeof provider.temperature === 'number' && Number.isFinite(provider.temperature) ? provider.temperature : 1
  return {
    ...defaultProviderTemplate.provider,
    ...provider,
    apiType: normalizeProviderApiType(provider.apiType),
    temperature: Math.min(2, Math.max(0, temperature)),
    reasoning: normalizeReasoning(provider.reasoning)
  }
}

function normalizeProviderTemplates(
  templates: unknown,
  fallbackProvider: ProviderSettings = defaultProviderTemplate.provider
): ProviderTemplate[] {
  if (!Array.isArray(templates) || templates.length === 0) {
    return [
      {
        ...defaultProviderTemplate,
        provider: normalizeProviderSettings(fallbackProvider)
      }
    ]
  }

  return templates.map((template, index) => {
    const candidate = template && typeof template === 'object' ? (template as Partial<ProviderTemplate>) : {}
    return {
      id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : `provider-template-${index + 1}`,
      name: typeof candidate.name === 'string' ? candidate.name : `Template ${index + 1}`,
      provider: normalizeProviderSettings(candidate.provider ?? fallbackProvider)
    }
  })
}

function normalizeActiveProviderTemplateId(activeId: unknown, templates: ProviderTemplate[]): string {
  if (typeof activeId === 'string' && templates.some((template) => template.id === activeId)) return activeId
  return templates[0]?.id ?? defaultProviderTemplate.id
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
  return Math.min(max, Math.max(min, n))
}

function normalizeReasoning(value: unknown): ReasoningMode {
  if (value === 'off' || value === 'low' || value === 'medium' || value === 'high') return value
  return 'on'
}

function normalizeOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function normalizeActionType(value: unknown): ActionType | null {
  return value === 'copy' || value === 'search' || value === 'prompt' || value === 'speak' ? value : null
}

// Actions are a freely managed list (add / edit / rename / delete / reorder).
// We only validate each entry — dropping unsupported types (e.g. the removed
// dictionary action) — and guarantee unique ids while preserving order.
function normalizeActionItems(actions: unknown): ActionItem[] {
  if (!Array.isArray(actions)) return defaultSettings.actions.map((action) => ({ ...action }))
  const seen = new Set<string>()
  const result: ActionItem[] = []
  for (const raw of actions) {
    if (!raw || typeof raw !== 'object') continue
    const candidate = raw as Partial<ActionItem>
    const type = normalizeActionType(candidate.type)
    if (!type) continue
    let id = typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : `action-${result.length + 1}`
    while (seen.has(id)) id = `${id}-${result.length + 1}`
    seen.add(id)
    const rawIcon = typeof candidate.icon === 'string' && candidate.icon.trim() ? candidate.icon : 'sparkles'
    // Built-in 'summarize' migrated from the old OCR scan-frame icon to the dedicated summary glyph.
    const icon = id === 'summarize' && rawIcon === 'scan-text' ? 'summarize' : rawIcon
    result.push({
      id,
      name: typeof candidate.name === 'string' ? candidate.name : '',
      enabled: candidate.enabled !== false,
      icon,
      type,
      promptTemplate: normalizeOptionalString(candidate.promptTemplate),
      searchUrlTemplate: normalizeOptionalString(candidate.searchUrlTemplate),
      providerTemplateId: normalizeOptionalString(candidate.providerTemplateId),
      model: normalizeOptionalString(candidate.model),
      reasoning: normalizeReasoning(candidate.reasoning),
      webSearch: typeof candidate.webSearch === 'boolean' ? candidate.webSearch : undefined,
      shortcut: normalizeOptionalString(candidate.shortcut)
    })
  }
  return appendMissingBuiltInActions(result)
}

function appendMissingBuiltInActions(actions: ActionItem[]): ActionItem[] {
  if (actions.some((action) => action.id === 'speak')) return actions

  const hasMigratableBuiltInAction = actions.some((action) =>
    defaultSettings.actions.some((defaultAction) => defaultAction.id !== 'speak' && defaultAction.id === action.id)
  )
  const speakAction = defaultSettings.actions.find((action) => action.id === 'speak')
  if (!hasMigratableBuiltInAction || !speakAction) return actions

  return [...actions, { ...speakAction }]
}

function normalizeTranslateAiReasoning(value: unknown): ReasoningMode {
  if (value === 'on' || value === 'low' || value === 'medium' || value === 'high') return value
  return 'off'
}

function normalizeAiTemperature(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const clamped = Math.min(2, Math.max(0, value))
  return Math.round(clamped * 100) / 100
}

function normalizeTranslateSettings(value: unknown): TranslateSettings {
  const raw = value && typeof value === 'object' ? (value as Partial<TranslateSettings>) : {}
  const baseFields: Omit<TranslateSettings, 'services'> = {
    deeplxEndpoint: typeof raw.deeplxEndpoint === 'string' ? raw.deeplxEndpoint : '',
    tencentClientKey: typeof raw.tencentClientKey === 'string' ? raw.tencentClientKey : '',
    aiProviderTemplateId: typeof raw.aiProviderTemplateId === 'string' ? raw.aiProviderTemplateId.trim() : '',
    aiModel: typeof raw.aiModel === 'string' ? raw.aiModel.trim() : '',
    aiReasoning: normalizeTranslateAiReasoning(raw.aiReasoning),
    aiTemperature: normalizeAiTemperature(raw.aiTemperature),
    aiPromptTemplate: typeof raw.aiPromptTemplate === 'string' ? raw.aiPromptTemplate : ''
  }
  // The stored order IS the display/request order — rebuilding it in default
  // order here silently discarded every reorder (the ↑↓ buttons appeared
  // dead). Preserve the caller's order, keep known ids only, dedupe.
  const stored = Array.isArray(raw.services) ? raw.services : []
  const seen = new Set<string>()
  const services: TranslateServiceConfig[] = []
  for (const item of stored) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue
    if (!(TRANSLATE_SERVICE_IDS as readonly string[]).includes(item.id) || seen.has(item.id)) continue
    seen.add(item.id)
    services.push({ id: item.id, enabled: item.enabled === true })
  }
  // 0.8.0 stored the whole six-service catalog; collapse that exact legacy
  // ordering to the slimmer opt-in default so existing installs land on the
  // curated three instead of a wall of cards. Any customized order (or an
  // added optional service) skips the migration.
  const legacyDefaultOrder = 'microsoft,iciba,icibaDict,tencent,yandex,deeplx'
  if (services.map((service) => service.id).join(',') === legacyDefaultOrder) {
    const enabledById = new Map(services.map((service) => [service.id, service.enabled]))
    const migrated: TranslateServiceId[] = ['microsoft', 'icibaDict', 'tencent']
    return {
      services: migrated.map((id) => ({ id, enabled: enabledById.get(id) ?? true })),
      ...baseFields
    }
  }
  return {
    services,
    ...baseFields
  }
}

function normalizeTtsSettings(value: unknown): TtsSettings {
  const raw = value && typeof value === 'object' ? (value as Partial<TtsSettings>) : {}
  const speed = typeof raw.speed === 'number' && Number.isFinite(raw.speed) ? raw.speed : defaultSettings.tts.speed
  const pitch = typeof raw.pitch === 'number' && Number.isFinite(raw.pitch) ? raw.pitch : defaultSettings.tts.pitch
  const service = raw.service === 'mimo' ? 'mimo' : 'openai'
  return {
    service,
    endpoint: typeof raw.endpoint === 'string' ? raw.endpoint : defaultSettings.tts.endpoint,
    voice: typeof raw.voice === 'string' && raw.voice.trim() ? raw.voice : defaultSettings.tts.voice,
    speed: Math.min(2, Math.max(0.5, speed)),
    pitch: Math.round(Math.min(50, Math.max(-50, pitch))),
    mimoApiKey: typeof raw.mimoApiKey === 'string' ? raw.mimoApiKey : '',
    mimoModel: typeof raw.mimoModel === 'string' && raw.mimoModel.trim() ? raw.mimoModel : 'mimo-v2.5-tts',
    mimoVoice: typeof raw.mimoVoice === 'string' && raw.mimoVoice.trim() ? raw.mimoVoice : '冰糖'
  }
}
