import { describe, expect, it } from 'vitest'
import {
  buildAssistantSystemPrompt,
  buildSearchUrl,
  interpolatePrompt,
  isDirectUrl,
  mergeSettings,
  normalizeSettings
} from './actions'
import { defaultSettings } from './defaults'
import type { TranslateServiceConfig } from './types'

describe('translate settings normalization', () => {
  it('preserves the provided service order across a merge (reorder persists)', () => {
    const merged = mergeSettings(defaultSettings, {
      translate: {
        ...defaultSettings.translate,
        services: [
          { id: 'tencent', enabled: true },
          { id: 'microsoft', enabled: false },
          { id: 'icibaDict', enabled: true }
        ]
      }
    })
    expect(merged.translate.services.map((service) => service.id)).toEqual(['tencent', 'microsoft', 'icibaDict'])
    expect(merged.translate.services.map((service) => service.enabled)).toEqual([true, false, true])
  })

  it('collapses the legacy 0.8.0 full-catalog order to the curated default', () => {
    const legacy: TranslateServiceConfig[] = [
      { id: 'microsoft', enabled: true },
      { id: 'iciba', enabled: false },
      { id: 'icibaDict', enabled: true },
      { id: 'tencent', enabled: true },
      { id: 'yandex', enabled: true },
      { id: 'deeplx', enabled: false }
    ]
    const merged = mergeSettings(defaultSettings, {
      translate: { ...defaultSettings.translate, services: legacy }
    })
    expect(merged.translate.services.map((service) => service.id)).toEqual(['microsoft', 'icibaDict', 'tencent'])
  })

  it('keeps customized orders untouched by the legacy migration', () => {
    const customized: TranslateServiceConfig[] = [
      { id: 'deeplx', enabled: true },
      { id: 'microsoft', enabled: true },
      { id: 'iciba', enabled: true },
      { id: 'icibaDict', enabled: true },
      { id: 'tencent', enabled: true },
      { id: 'yandex', enabled: true }
    ]
    const merged = mergeSettings(defaultSettings, {
      translate: { ...defaultSettings.translate, services: customized }
    })
    expect(merged.translate.services.map((service) => service.id)).toEqual([
      'deeplx',
      'microsoft',
      'iciba',
      'icibaDict',
      'tencent',
      'yandex'
    ])
  })

  it('drops unknown service ids and dedupes', () => {
    const merged = mergeSettings(defaultSettings, {
      translate: {
        ...defaultSettings.translate,
        services: [
          { id: 'nope' as never, enabled: true },
          { id: 'microsoft', enabled: true },
          { id: 'microsoft', enabled: false }
        ]
      }
    })
    expect(merged.translate.services).toEqual([{ id: 'microsoft', enabled: true }])
  })

  it('preserves built-in ai translate service and advanced AI options across merge/normalize', () => {
    const merged = mergeSettings(defaultSettings, {
      translate: {
        ...defaultSettings.translate,
        services: [...defaultSettings.translate.services, { id: 'ai', enabled: true }],
        aiProviderTemplateId: 'tpl-deepseek',
        aiModel: ' deepseek-v4.1-flash-sg ',
        aiReasoning: 'medium',
        aiTemperature: 0.35,
        aiPromptTemplate: 'Translate to {{to}}:\n{{text}}'
      }
    })
    expect(merged.translate.services.some((s) => s.id === 'ai' && s.enabled)).toBe(true)
    expect(merged.translate.aiProviderTemplateId).toBe('tpl-deepseek')
    expect(merged.translate.aiModel).toBe('deepseek-v4.1-flash-sg')
    expect(merged.translate.aiReasoning).toBe('medium')
    expect(merged.translate.aiTemperature).toBe(0.35)
    expect(merged.translate.aiPromptTemplate).toBe('Translate to {{to}}:\n{{text}}')

    const clamped = normalizeSettings({
      translate: {
        services: [{ id: 'ai', enabled: true }],
        aiProviderTemplateId: 99 as never,
        aiModel: 123 as never,
        aiReasoning: 'extreme' as never,
        aiTemperature: 5,
        aiPromptTemplate: null as never
      } as never
    })
    expect(clamped.translate.services).toEqual([{ id: 'ai', enabled: true }])
    expect(clamped.translate.aiProviderTemplateId).toBe('')
    expect(clamped.translate.aiModel).toBe('')
    expect(clamped.translate.aiReasoning).toBe('off')
    expect(clamped.translate.aiTemperature).toBe(2)
    expect(clamped.translate.aiPromptTemplate).toBe('')

    const unsetTemp = normalizeSettings({
      translate: {
        services: [{ id: 'ai', enabled: true }],
        aiTemperature: Number.NaN
      } as never
    })
    expect(unsetTemp.translate.aiTemperature).toBeUndefined()
  })
})

describe('selection actions', () => {
  it('interpolates selected text into prompt templates', () => {
    expect(interpolatePrompt('Explain: {{text}}', ' hello ')).toBe('Explain: hello')
  })

  it('interpolates target language into prompt templates', () => {
    expect(interpolatePrompt('Translate into {{language}}: {{text}}', 'hello', { language: 'Simplified Chinese' })).toBe(
      'Translate into Simplified Chinese: hello'
    )
  })

  it('appends text when a prompt has no placeholder', () => {
    expect(interpolatePrompt('Explain this', 'hello')).toBe('Explain this\n\nhello')
  })

  it('builds search URLs with encoded query text', () => {
    expect(
      buildSearchUrl(
        {
          id: 'search',
          name: 'Search',
          enabled: true,
          icon: 'search',
          type: 'search',
          searchUrlTemplate: 'https://example.com?q={{query}}'
        },
        'hello world'
      )
    ).toBe('https://example.com?q=hello%20world')
  })

  it('passes web/mail URLs through but searches local paths as text', () => {
    expect(isDirectUrl('https://example.com')).toBe(true)
    expect(isDirectUrl('mailto:someone@example.com')).toBe(true)
    // Local paths must never reach shell.openExternal (executes on Windows).
    expect(isDirectUrl('/Users/me/file.txt')).toBe(false)
    expect(isDirectUrl('C:\\Users\\Public\\payload.lnk')).toBe(false)
    expect(isDirectUrl('hello world')).toBe(false)
  })

  it('includes a default speak action for reading selected text aloud', () => {
    expect(defaultSettings.actions.find((action) => action.id === 'speak')).toMatchObject({
      type: 'speak',
      icon: 'volume-2'
    })
  })

  it('merges provider settings without dropping defaults', () => {
    const merged = mergeSettings(defaultSettings, { provider: { model: 'custom-model' } })
    expect(merged.provider.model).toBe('custom-model')
    expect(merged.provider.baseUrl).toBe(defaultSettings.provider.baseUrl)
    expect(merged.provider.temperature).toBe(1)
    expect(merged.provider.reasoning).toBe('on')
  })

  it('normalizes provider model parameters and syncs them to the active template', () => {
    const merged = mergeSettings(defaultSettings, { provider: { temperature: 0.3, reasoning: 'medium' } })

    expect(merged.provider.temperature).toBe(0.3)
    expect(merged.provider.reasoning).toBe('medium')
    expect(merged.providerTemplates[0]?.provider).toMatchObject({ temperature: 0.3, reasoning: 'medium' })
  })

  it('merges shortcut settings without dropping the other shortcut', () => {
    const merged = mergeSettings(defaultSettings, { shortcuts: { processSelection: 'CommandOrControl+Alt+S' } })
    expect(merged.shortcuts.processSelection).toBe('CommandOrControl+Alt+S')
    expect(merged.shortcuts.toggleAssistant).toBe(defaultSettings.shortcuts.toggleAssistant)
  })

  it('normalizes old settings by adding default shortcuts', () => {
    const { shortcuts: _shortcuts, ...oldSettings } = defaultSettings
    const normalized = normalizeSettings(oldSettings)
    expect(normalized.shortcuts).toEqual(defaultSettings.shortcuts)
  })

  it('defaults theme to system during normalization', () => {
    const { theme: _theme, ...oldSettings } = defaultSettings
    const normalized = normalizeSettings(oldSettings)
    expect(normalized.theme).toBe('system')
  })

  it('strips deprecated showToolbarAppIcon during normalization', () => {
    const normalized = normalizeSettings({ ...defaultSettings, showToolbarAppIcon: true })
    expect('showToolbarAppIcon' in normalized).toBe(false)
  })

  it('migrates built-in summarize action from legacy scan-text icon to summarize', () => {
    const legacyActions = defaultSettings.actions.map((action) =>
      action.id === 'summarize' ? { ...action, icon: 'scan-text' } : action
    )
    const normalized = normalizeSettings({ ...defaultSettings, actions: legacyActions })
    expect(normalized.actions.find((action) => action.id === 'summarize')?.icon).toBe('summarize')
  })

  it('defaults provider api type to openai during normalization', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      provider: {
        ...defaultSettings.provider,
        apiType: undefined
      }
    })
    expect(normalized.provider.apiType).toBe('openai')
  })

  it('creates a default provider template when old settings have no templates', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      providerTemplates: undefined,
      activeProviderTemplateId: undefined
    })
    expect(normalized.providerTemplates).toHaveLength(1)
    expect(normalized.activeProviderTemplateId).toBe(normalized.providerTemplates[0]?.id)
  })

  it('keeps cleared provider template names instead of restoring Template 1', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      providerTemplates: [{ ...defaultSettings.providerTemplates[0], name: '' }]
    })

    expect(normalized.providerTemplates[0]?.name).toBe('')
  })

  it('updates the active provider template when provider fields change', () => {
    const merged = mergeSettings(defaultSettings, { provider: { model: 'claude-3-5-sonnet-latest' } })
    expect(merged.provider.model).toBe('claude-3-5-sonnet-latest')
    expect(merged.providerTemplates[0]?.provider.model).toBe('claude-3-5-sonnet-latest')
  })

  it('switches current provider when active provider template changes', () => {
    const merged = normalizeSettings({
      ...defaultSettings,
      providerTemplates: [
        {
          id: 'template-openai',
          name: 'OpenAI',
          provider: { ...defaultSettings.provider, model: 'gpt-4o-mini' }
        },
        {
          id: 'template-anthropic',
          name: 'Anthropic',
          provider: {
            ...defaultSettings.provider,
            apiType: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            model: 'claude-3-5-sonnet-latest'
          }
        }
      ],
      activeProviderTemplateId: 'template-anthropic'
    })
    expect(merged.provider.apiType).toBe('anthropic')
    expect(merged.provider.model).toBe('claude-3-5-sonnet-latest')
  })

  it('clamps appearance window size and font size, and validates autoLaunch', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      actionWindowWidth: 50,
      actionWindowHeight: 99999,
      fontSize: 2,
      fontFamily: 'Consolas',
      autoLaunch: 'yes'
    })
    expect(normalized.actionWindowWidth).toBe(320)
    expect(normalized.actionWindowHeight).toBe(1200)
    expect(normalized.fontSize).toBe(10)
    expect(normalized.fontFamily).toBe('Consolas')
    expect(normalized.autoLaunch).toBe(false)
  })

  it('keeps valid appearance settings and autoLaunch=true', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      actionWindowWidth: 700,
      actionWindowHeight: 500,
      fontSize: 16,
      autoLaunch: true
    })
    expect(normalized.actionWindowWidth).toBe(700)
    expect(normalized.actionWindowHeight).toBe(500)
    expect(normalized.fontSize).toBe(16)
    expect(normalized.autoLaunch).toBe(true)
  })

  it('defaults appearance settings during normalization of old settings', () => {
    const { actionWindowWidth: _w, fontSize: _f, autoLaunch: _a, ...oldSettings } = defaultSettings
    const normalized = normalizeSettings(oldSettings)
    expect(normalized.actionWindowWidth).toBe(defaultSettings.actionWindowWidth)
    expect(normalized.fontSize).toBe(defaultSettings.fontSize)
    expect(normalized.autoLaunch).toBe(false)
  })

  it('forces provider temperature to 1 during normalization', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      provider: {
        ...defaultSettings.provider,
        temperature: 0.2
      }
    })
    expect(normalized.provider.temperature).toBe(1)
  })

  it('maps removed ctrlkey trigger mode back to selected', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      triggerMode: 'ctrlkey'
    })
    expect(normalized.triggerMode).toBe('selected')
  })

  it('drops removed actionWindowOpacity settings during normalization', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      actionWindowOpacity: 40
    })
    expect('actionWindowOpacity' in (normalized as object)).toBe(false)
  })

  it('keeps a cleared prompt template instead of restoring defaults (actions are user-owned)', () => {
    const oldSettings = {
      ...defaultSettings,
      actions: defaultSettings.actions.map((action) => (action.id === 'translate' ? { ...action, promptTemplate: undefined } : action))
    }
    const normalized = normalizeSettings(oldSettings)
    expect(normalized.actions.find((action) => action.id === 'translate')?.promptTemplate).toBeUndefined()
  })

  it('adds the built-in speak action when normalizing settings from before speech support', () => {
    const oldActions = defaultSettings.actions.filter((action) => action.id !== 'speak')
    const normalized = normalizeSettings({ ...defaultSettings, actions: oldActions })

    expect(normalized.actions.find((action) => action.id === 'speak')).toMatchObject({
      type: 'speak',
      icon: 'volume-2'
    })
  })

  it('preserves valid action types and drops unsupported ones', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      actions: [
        { id: 'a', name: 'A', enabled: true, icon: 'sparkles', type: 'prompt' },
        { id: 'b', name: 'B', enabled: true, icon: 'copy', type: 'copy' },
        { id: 'd', name: 'D', enabled: true, icon: 'volume-2', type: 'speak' },
        { id: 'c', name: 'C', enabled: true, icon: 'book-open', type: 'dictionary' }
      ]
    })
    const ids = normalized.actions.map((action) => action.id)
    expect(ids).toContain('a')
    expect(ids).toContain('b')
    expect(ids).toContain('d')
    expect(ids).not.toContain('c')
    expect(normalized.actions.find((action) => action.id === 'a')?.type).toBe('prompt')
    expect(normalized.actions.find((action) => action.id === 'b')?.type).toBe('copy')
    expect(normalized.actions.find((action) => action.id === 'd')?.type).toBe('speak')
  })

  it('keeps user-added actions with shortcut and reasoning', () => {
    const custom = {
      id: 'my-action',
      name: 'My Action',
      enabled: true,
      icon: 'sparkles',
      type: 'prompt' as const,
      promptTemplate: 'Do: {{text}}',
      providerTemplateId: 'tpl-2',
      reasoning: 'off' as const,
      shortcut: 'CommandOrControl+Alt+M'
    }
    const normalized = normalizeSettings({ ...defaultSettings, actions: [custom] })
    expect(normalized.actions).toHaveLength(1)
    expect(normalized.actions[0]).toMatchObject({
      id: 'my-action',
      providerTemplateId: 'tpl-2',
      reasoning: 'off',
      shortcut: 'CommandOrControl+Alt+M'
    })
  })

  it('keeps valid action reasoning intensities and falls back for invalid values', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      actions: [
        { id: 'deep', name: 'Deep', enabled: true, icon: 'sparkles', type: 'prompt', reasoning: 'high' },
        { id: 'legacy', name: 'Legacy', enabled: true, icon: 'sparkles', type: 'prompt', reasoning: 'on' },
        { id: 'bad', name: 'Bad', enabled: true, icon: 'sparkles', type: 'prompt', reasoning: 'maximum' }
      ]
    })

    expect(normalized.actions.find((action) => action.id === 'deep')?.reasoning).toBe('high')
    expect(normalized.actions.find((action) => action.id === 'legacy')?.reasoning).toBe('on')
    expect(normalized.actions.find((action) => action.id === 'bad')?.reasoning).toBe('on')
  })

  it('normalizes legacy MCP injection flags into connection-only configurations', () => {
    const normalized = normalizeSettings({
      ...defaultSettings,
      mcpServers: [
        { id: 'legacy', name: 'Legacy', transport: 'stdio', command: 'npx legacy', enabled: true },
        { id: 'previous-opt-out', name: 'Previous opt-out', transport: 'http', url: 'https://example.com/mcp', enabled: true, inject: false }
      ]
    })

    expect(normalized.mcpServers).toHaveLength(2)
    expect(normalized.mcpServers.every((server) => server.enabled)).toBe(true)
    expect(normalized.mcpServers.every((server) => !Object.hasOwn(server, 'inject'))).toBe(true)
  })

  it('builds a fixed language system prompt without custom prompt content', () => {
    expect(
      buildAssistantSystemPrompt({
        language: 'zh-CN'
      })
    ).toContain('Always answer in Simplified Chinese')
    expect(
      buildAssistantSystemPrompt({
        language: 'en'
      })
    ).toContain('Always answer in English. Match this response language even if the selected text or action prompt uses another language.')
  })

  it('merges an action prompt update without changing other actions', () => {
    const nextActions = defaultSettings.actions.map((action) =>
      action.id === 'explain' ? { ...action, promptTemplate: 'Custom explain: {{text}}' } : action
    )
    const merged = mergeSettings(defaultSettings, { actions: nextActions })
    expect(merged.actions.find((action) => action.id === 'explain')?.promptTemplate).toBe('Custom explain: {{text}}')
    expect(merged.actions.find((action) => action.id === 'translate')?.promptTemplate).toBe(
      defaultSettings.actions.find((action) => action.id === 'translate')?.promptTemplate
    )
  })
})

describe('multi-theme settings normalization', () => {
  it('preserves explicit null primaryColor (follow system accent)', () => {
    const withNull = mergeSettings(defaultSettings, { primaryColor: null })
    expect(withNull.primaryColor).toBeNull()
    const afterOtherPatch = mergeSettings(withNull, { pureBlack: true })
    expect(afterOtherPatch.primaryColor).toBeNull()
    expect(afterOtherPatch.pureBlack).toBe(true)
  })

  it('normalizes shorthand and uppercase hex colors and falls back for invalid inputs', () => {
    const merged = normalizeSettings({
      primaryColor: '  #F0A ',
      primaryColors: ['#007AFF', '#007aff', 'not-a-color', '#34c'],
      colorStyle: 'tinted',
      pureBlack: true
    })
    expect(merged.primaryColor).toBe('#ff00aa')
    expect(merged.primaryColors).toEqual(['#007aff', '#3344cc'])
    expect(merged.colorStyle).toBe('tinted')
    expect(merged.pureBlack).toBe(true)

    const corrupted = normalizeSettings({
      primaryColor: 'javascript:alert(1)' as never,
      primaryColors: 'bad' as never,
      colorStyle: 'neon' as never,
      chatColorMode: 'rainbow' as never,
      pureBlack: 'yes' as never
    })
    expect(corrupted.primaryColor).toBe(defaultSettings.primaryColor)
    expect(corrupted.primaryColors).toEqual(defaultSettings.primaryColors)
    expect(corrupted.colorStyle).toBe('vivid')
    expect(corrupted.chatColorMode).toBe('semantic')
    expect(corrupted.pureBlack).toBe(false)

    expect(normalizeSettings({ chatColorMode: 'theme' }).chatColorMode).toBe('theme')
    expect(normalizeSettings({ chatColorMode: 'minimal' }).chatColorMode).toBe('minimal')
  })

  it('normalizes smartAutoCompact boolean and falls back to default on invalid values', () => {
    expect(normalizeSettings({}).smartAutoCompact).toBe(true)
    expect(normalizeSettings({ smartAutoCompact: false }).smartAutoCompact).toBe(false)
    expect(normalizeSettings({ smartAutoCompact: 'yes' as never }).smartAutoCompact).toBe(true)
  })

  it('normalizes clipboardFallbackMode and defaults invalid values to compat', () => {
    expect(defaultSettings.clipboardFallbackMode).toBe('compat')
    expect(normalizeSettings({}).clipboardFallbackMode).toBe('compat')
    expect(normalizeSettings({ clipboardFallbackMode: 'off' }).clipboardFallbackMode).toBe('off')
    expect(normalizeSettings({ clipboardFallbackMode: 'compat' }).clipboardFallbackMode).toBe('compat')
    expect(normalizeSettings({ clipboardFallbackMode: 'all' }).clipboardFallbackMode).toBe('all')
    expect(normalizeSettings({ clipboardFallbackMode: 'unsafe' as never }).clipboardFallbackMode).toBe('compat')
    expect(normalizeSettings({ clipboardFallbackMode: 123 as never }).clipboardFallbackMode).toBe('compat')
  })
})
