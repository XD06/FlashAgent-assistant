import { describe, expect, it } from 'vitest'
import type { ActionItem } from '@shared/types'
import {
  cascadeWindowOrigin,
  classifySelectionGesture,
  hasUsableSelectionRect,
  isPointInsideToolbarHitbox,
  isPointNearSelectionRect,
  isValidSelectionPoint,
  pickReusableSubWindow,
  resolveClipboardFallbackConfig,
  resolveLiveActionItem
} from './selectionWindowPolicy'

describe('selectionWindowPolicy', () => {
  it('prefers hidden warm windows first, then unpinned visible, never pinned visible', () => {
    const pinnedVisible = { id: 'p', win: 'pinned', visible: true, pinned: true }
    const hidden = { id: 'h', win: 'hidden', visible: false, pinned: true }
    const unpinnedVisible = { id: 'u', win: 'unpinned', visible: true, pinned: false }

    expect(pickReusableSubWindow([pinnedVisible, hidden, unpinnedVisible])).toBe('hidden')
    expect(pickReusableSubWindow([pinnedVisible, unpinnedVisible])).toBe('unpinned')
    expect(pickReusableSubWindow([pinnedVisible])).toBeNull()
    expect(pickReusableSubWindow([hidden, unpinnedVisible], true)).toBeNull()
  })

  it('resolves latest edited action settings by id and keeps ephemeral vision fallback', () => {
    const liveExplain: ActionItem = {
      id: 'explain',
      name: '深度解释',
      enabled: true,
      icon: 'circle-help',
      type: 'prompt',
      promptTemplate: 'updated prompt {{text}}',
      model: 'claude-3-7-sonnet'
    }
    const staleExplain: ActionItem = { ...liveExplain, promptTemplate: 'old prompt' }
    const visionAction: ActionItem = {
      id: 'screenshot-explain-1234',
      name: 'AI 识图',
      enabled: true,
      icon: 'scan',
      type: 'prompt'
    }

    expect(resolveLiveActionItem([liveExplain], staleExplain)).toBe(liveExplain)
    expect(resolveLiveActionItem([liveExplain], visionAction)).toBe(visionAction)
  })

  it('cascades new sibling windows and clamps inside display work area', () => {
    const area = { x: 0, y: 0, width: 1200, height: 800 }
    expect(cascadeWindowOrigin(300, 200, 500, 420, area, 0)).toEqual({ x: 300, y: 200 })
    expect(cascadeWindowOrigin(300, 200, 500, 420, area, 2)).toEqual({ x: 348, y: 248 })
    expect(cascadeWindowOrigin(1000, 600, 500, 420, area, 3)).toEqual({ x: 692, y: 372 })
  })

  it('filters out selection-hook sentinel (-99999) and bogus all-zero UIA selection bounds', () => {
    expect(isValidSelectionPoint({ x: 420, y: 310 })).toBe(true)
    expect(isValidSelectionPoint({ x: -99999, y: -99999 })).toBe(false)
    expect(isValidSelectionPoint({ x: Number.NaN, y: 10 })).toBe(false)

    const zeroCorner = { x: 0, y: 0 }
    expect(
      hasUsableSelectionRect({
        startTop: zeroCorner,
        startBottom: zeroCorner,
        endTop: zeroCorner,
        endBottom: zeroCorner,
        mousePosEnd: { x: 1400, y: 600 }
      })
    ).toBe(false)

    expect(
      hasUsableSelectionRect({
        startTop: { x: 120, y: 220 },
        startBottom: { x: 120, y: 240 },
        endTop: { x: 300, y: 220 },
        endBottom: { x: 300, y: 240 },
        mousePosEnd: zeroCorner
      })
    ).toBe(true)
  })

  it('accepts DPI-rounded clicks near toolbar edges while rejecting clicks outside the pill', () => {
    const bounds = { x: 500, y: 300, width: 422 }
    expect(isPointInsideToolbarHitbox({ x: 516, y: 316 }, bounds, 390, 16, 36)).toBe(true)
    expect(isPointInsideToolbarHitbox({ x: 514, y: 314 }, bounds, 390, 16, 36)).toBe(true)
    expect(isPointInsideToolbarHitbox({ x: 908, y: 353 }, bounds, 390, 16, 36)).toBe(true)
    expect(isPointInsideToolbarHitbox({ x: 495, y: 330 }, bounds, 390, 16, 36)).toBe(false)
    expect(isPointInsideToolbarHitbox({ x: 700, y: 360 }, bounds, 390, 16, 36)).toBe(false)
  })

  it('resolves clipboard fallback config safely per mode and platform', () => {
    expect(resolveClipboardFallbackConfig('off', 'win32', 'FlashAgent.exe')).toEqual({
      enabled: false,
      filterMode: 'default',
      filterList: [],
      excludeCursorDetectList: [],
      delayReadList: []
    })

    const winCompat = resolveClipboardFallbackConfig('compat', 'win32', 'chrome.exe')
    expect(winCompat.enabled).toBe(true)
    expect(winCompat.filterMode).toBe('include')
    expect(winCompat.filterList).not.toContain('chrome.exe')
    expect(winCompat.filterList).toEqual(expect.arrayContaining(['msedge.exe', 'wechat.exe', 'acrobat.exe']))
    expect(winCompat.filterList).not.toContain('wt.exe')
    expect(winCompat.filterList).not.toContain('powershell.exe')
    expect(winCompat.filterList).not.toContain('cmd.exe')
    expect(winCompat.excludeCursorDetectList).toContain('acrobat.exe')
    expect(winCompat.delayReadList).toContain('acrobat.exe')

    const winCompatReal = resolveClipboardFallbackConfig('compat', 'win32', 'FlashAgent-assistant.exe')
    expect(winCompatReal.filterList).toContain('chrome.exe')

    const winAll = resolveClipboardFallbackConfig('all', 'win32', 'MyCustomHost.exe')
    expect(winAll.enabled).toBe(true)
    expect(winAll.filterMode).toBe('exclude')
    expect(winAll.filterList).toEqual(
      expect.arrayContaining([
        'wt.exe',
        'windowsterminal.exe',
        'cmd.exe',
        'powershell.exe',
        'pwsh.exe',
        'explorer.exe',
        'flashagent-assistant.exe',
        'electron.exe',
        'mycustomhost.exe'
      ])
    )
    expect(winAll.excludeCursorDetectList).toContain('cajviewer.exe')
    expect(winAll.delayReadList).toContain('wps.exe')

    const macCompat = resolveClipboardFallbackConfig('compat', 'darwin', 'FlashAgent-assistant')
    expect(macCompat.enabled).toBe(true)
    expect(macCompat.filterMode).toBe('include')
    expect(macCompat.filterList).toEqual(expect.arrayContaining(['google chrome', 'safari', 'wechat', 'preview']))
    expect(macCompat.excludeCursorDetectList).toEqual([])
    expect(macCompat.delayReadList).toEqual([])

    const macAll = resolveClipboardFallbackConfig('all', 'darwin', 'CustomApp')
    expect(macAll.enabled).toBe(true)
    expect(macAll.filterMode).toBe('exclude')
    expect(macAll.filterList).toEqual(expect.arrayContaining(['terminal', 'iterm2', 'finder', 'customapp']))

    expect(resolveClipboardFallbackConfig('compat', 'linux').enabled).toBe(false)
  })

  it('classifies drags and HiDPI-jitter double-clicks while rejecting invalid gestures', () => {
    expect(
      classifySelectionGesture({ x: 100, y: 200, time: 1000, button: 0 }, { x: 107, y: 200, time: 1120, button: 0 }, null)
    ).toBe('drag')

    // HiDPI dead-zone double-click (5px jitter inside click + 7px drift between clicks)
    const firstClick = { x: 300, y: 400, downTime: 1000, upTime: 1090 }
    expect(
      classifySelectionGesture(
        { x: 302, y: 401, time: 1210, button: 0 },
        { x: 307, y: 404, time: 1290, button: 0 },
        firstClick
      )
    ).toBe('double-click')

    // Too slow between clicks -> rejected
    expect(
      classifySelectionGesture(
        { x: 300, y: 400, time: 2000, button: 0 },
        { x: 301, y: 400, time: 2050, button: 0 },
        firstClick
      )
    ).toBeNull()

    // Right button -> rejected even when dragged
    expect(
      classifySelectionGesture({ x: 100, y: 200, time: 1000, button: 2 }, { x: 180, y: 200, time: 1120, button: 2 }, null)
    ).toBeNull()

    // Drag longer than 8s -> rejected
    expect(
      classifySelectionGesture({ x: 100, y: 200, time: 1000, button: 0 }, { x: 200, y: 200, time: 9500, button: 0 }, null)
    ).toBeNull()
  })

  it('checks pointer proximity to UIA selection bounds to avoid unrelated drag re-triggers', () => {
    const selectionRect = {
      startTop: { x: 200, y: 300 },
      startBottom: { x: 200, y: 324 },
      endTop: { x: 500, y: 300 },
      endBottom: { x: 500, y: 324 }
    }
    expect(isPointNearSelectionRect([{ x: 540, y: 330 }], selectionRect)).toBe(true)
    expect(isPointNearSelectionRect([{ x: 300, y: 20 }], selectionRect)).toBe(false)
    expect(isPointNearSelectionRect([{ x: -99999, y: -99999 }], selectionRect)).toBe(false)
  })
})
