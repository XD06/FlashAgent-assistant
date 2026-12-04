import type { ActionItem, ClipboardFallbackMode } from '@shared/types'

export interface WindowReuseCandidate<T> {
  win: T
  visible: boolean
  pinned: boolean
}

/**
 * Pick an existing sub-window to reuse when opening an action/translate view:
 * - `forceNew`: always create a brand new window.
 * - Prefer a hidden warm-cached window first (closed earlier -> instant reopen).
 * - Never hijack a visible window that the user explicitly pinned (`alwaysOnTop`).
 * - Reuse an unpinned visible window when no hidden window is available.
 */
export function pickReusableSubWindow<T>(
  candidates: readonly WindowReuseCandidate<T>[],
  forceNew = false
): T | null {
  if (forceNew) return null
  const hidden = candidates.find((candidate) => !candidate.visible)
  if (hidden) return hidden.win
  const unpinnedVisible = candidates.find((candidate) => candidate.visible && !candidate.pinned)
  if (unpinnedVisible) return unpinnedVisible.win
  return null
}

/** Resolve the latest ActionItem from live settings by ID, falling back gracefully
 * (e.g. for ephemeral screenshot vision actions). */
export function resolveLiveActionItem(actions: readonly ActionItem[], action: ActionItem): ActionItem {
  return actions.find((item) => item.id === action.id) ?? action
}

/** Cascade a newly spawned sibling window slightly away from existing open windows,
 * clamping cleanly inside the target display work area. */
export function cascadeWindowOrigin(
  baseX: number,
  baseY: number,
  width: number,
  height: number,
  area: { x: number; y: number; width: number; height: number },
  siblingCount: number
): { x: number; y: number } {
  const step = Math.min(siblingCount, 5) * 24
  const maxX = Math.max(area.x + 8, area.x + area.width - width - 8)
  const maxY = Math.max(area.y + 8, area.y + area.height - height - 8)
  return {
    x: Math.max(area.x + 8, Math.min(baseX + step, maxX)),
    y: Math.max(area.y + 8, Math.min(baseY + step, maxY))
  }
}

export interface ScreenPoint {
  x: number
  y: number
}

// selection-hook emits -99999 (INVALID_COORDINATE) when native UIA bounds are unavailable.
const INVALID_COORDINATE_THRESHOLD = -9000

export function isValidSelectionPoint(point: ScreenPoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x > INVALID_COORDINATE_THRESHOLD &&
    point.y > INVALID_COORDINATE_THRESHOLD
  )
}

/** Reject sentinel (-99999) or degenerate all-zero UIA selection bounds when the cursor
 * itself is nowhere near (0, 0), so the toolbar doesn't jump to the primary corner. */
export function hasUsableSelectionRect(selection: {
  startTop: ScreenPoint
  startBottom: ScreenPoint
  endTop: ScreenPoint
  endBottom: ScreenPoint
  mousePosEnd: ScreenPoint
}): boolean {
  const corners = [selection.startTop, selection.startBottom, selection.endTop, selection.endBottom]
  if (!corners.every(isValidSelectionPoint)) return false
  const allZero = corners.every((pt) => pt.x === 0 && pt.y === 0)
  if (!allZero) return true
  const cursorValid = isValidSelectionPoint(selection.mousePosEnd)
  const cursorNearOrigin = cursorValid && Math.abs(selection.mousePosEnd.x) <= 64 && Math.abs(selection.mousePosEnd.y) <= 64
  return cursorNearOrigin
}

/** Check whether a mouse-down DIP coordinate lands inside the visible toolbar pill
 * with small DPI-rounding slop, staying well inside the surrounding shadow padding. */
export function isPointInsideToolbarHitbox(
  point: ScreenPoint,
  bounds: { x: number; y: number; width: number },
  toolbarWidth: number,
  shadowPadding: number,
  toolbarHeight: number,
  hitSlop = 4
): boolean {
  const pillWidth = Math.max(toolbarWidth, bounds.width - shadowPadding * 2)
  return (
    point.x >= bounds.x + shadowPadding - hitSlop &&
    point.x <= bounds.x + shadowPadding + pillWidth + hitSlop &&
    point.y >= bounds.y + shadowPadding - hitSlop &&
    point.y <= bounds.y + shadowPadding + toolbarHeight + hitSlop
  )
}

export interface ClipboardFallbackConfig {
  enabled: boolean
  filterMode: 'default' | 'include' | 'exclude'
  filterList: string[]
  excludeCursorDetectList: string[]
  delayReadList: string[]
}

const CLIPBOARD_COMPAT_APPS_WIN: readonly string[] = [
  'chrome.exe',
  'msedge.exe',
  'firefox.exe',
  'brave.exe',
  'arc.exe',
  'opera.exe',
  'vivaldi.exe',
  '360chrome.exe',
  '360chromex.exe',
  'qqbrowser.exe',
  'sogouexplorer.exe',
  'browser.exe',
  'centbrowser.exe',
  'zen.exe',
  'floorp.exe',
  'waterfox.exe',
  'wechat.exe',
  'weixin.exe',
  'feishu.exe',
  'lark.exe',
  'dingtalk.exe',
  'qq.exe',
  'tim.exe',
  'telegram.exe',
  'discord.exe',
  'slack.exe',
  'notion.exe',
  'obsidian.exe',
  'typora.exe',
  'siyuan.exe',
  'logseq.exe',
  'wps.exe',
  'winword.exe',
  'excel.exe',
  'powerpnt.exe',
  'acrobat.exe',
  'acrord32.exe',
  'foxitpdfreader.exe',
  'foxitreader.exe',
  'sumatrapdf.exe',
  'cajviewer.exe',
  'zotero.exe',
  'calibre.exe',
  'ebook-viewer.exe'
]

const CLIPBOARD_EXCLUDE_APPS_WIN: readonly string[] = [
  'windowsterminal.exe',
  'wt.exe',
  'cmd.exe',
  'powershell.exe',
  'pwsh.exe',
  'conhost.exe',
  'mintty.exe',
  'bash.exe',
  'git-bash.exe',
  'alacritty.exe',
  'wezterm-gui.exe',
  'kitty.exe',
  'hyper.exe',
  'tabby.exe',
  'cmder.exe',
  'conemu.exe',
  'conemu64.exe',
  'xshell.exe',
  'securecrt.exe',
  'putty.exe',
  'mobaxterm.exe',
  'finalshell.exe',
  'electerm.exe',
  'warp.exe',
  'rio.exe',
  'explorer.exe',
  'flashagent-assistant.exe',
  'electron.exe'
]

const WIN_EXCLUDE_CURSOR_DETECT_APPS: readonly string[] = [
  'acrobat.exe',
  'acrord32.exe',
  'cajviewer.exe',
  'foxitpdfreader.exe',
  'foxitreader.exe',
  'sumatrapdf.exe'
]

const WIN_DELAY_READ_APPS: readonly string[] = ['acrobat.exe', 'acrord32.exe', 'wps.exe']

const CLIPBOARD_COMPAT_APPS_MAC: readonly string[] = [
  'google chrome',
  'microsoft edge',
  'firefox',
  'safari',
  'arc',
  'brave browser',
  'wechat',
  'feishu',
  'lark',
  'notion',
  'obsidian',
  'preview',
  'adobe acrobat'
]

const CLIPBOARD_EXCLUDE_APPS_MAC: readonly string[] = [
  'terminal',
  'iterm2',
  'warp',
  'alacritty',
  'wezterm',
  'kitty',
  'hyper',
  'finder',
  'flashagent-assistant',
  'electron'
]

/** Resolve native selection-hook clipboard fallback policy while strictly isolating
 * terminals/shells, desktop shells, and the Electron host process itself. */
export function resolveClipboardFallbackConfig(
  mode: ClipboardFallbackMode,
  platform: NodeJS.Platform,
  currentExecutableName?: string
): ClipboardFallbackConfig {
  if (mode === 'off' || (platform !== 'win32' && platform !== 'darwin')) {
    return {
      enabled: false,
      filterMode: 'default',
      filterList: [],
      excludeCursorDetectList: [],
      delayReadList: []
    }
  }

  const selfName = currentExecutableName?.trim().toLowerCase() ?? ''
  const isWin = platform === 'win32'
  const compatApps = isWin ? CLIPBOARD_COMPAT_APPS_WIN : CLIPBOARD_COMPAT_APPS_MAC
  const excludeApps = isWin ? CLIPBOARD_EXCLUDE_APPS_WIN : CLIPBOARD_EXCLUDE_APPS_MAC
  const excludeCursorDetectList = isWin ? [...WIN_EXCLUDE_CURSOR_DETECT_APPS] : []
  const delayReadList = isWin ? [...WIN_DELAY_READ_APPS] : []

  if (mode === 'compat') {
    return {
      enabled: true,
      filterMode: 'include',
      filterList: selfName ? compatApps.filter((name) => name !== selfName) : [...compatApps],
      excludeCursorDetectList,
      delayReadList
    }
  }

  const filterList = [...excludeApps]
  if (selfName && !filterList.includes(selfName)) {
    filterList.push(selfName)
  }
  return {
    enabled: true,
    filterMode: 'exclude',
    filterList,
    excludeCursorDetectList,
    delayReadList
  }
}

export interface SelectionGestureSample {
  x: number
  y: number
  time: number
  button?: number
}

export interface ClickGestureSample {
  x: number
  y: number
  downTime: number
  upTime: number
}

/** Classify a left-button mouse-down/up pair into a drag or HiDPI-tolerant double-click
 * so delayed UIA retry can bridge async accessibility updates and the 3..8px dead zone. */
export function classifySelectionGesture(
  down: SelectionGestureSample,
  up: SelectionGestureSample,
  prevClick: ClickGestureSample | null
): 'drag' | 'double-click' | null {
  if ((down.button !== undefined && down.button !== 0) || (up.button !== undefined && up.button !== 0)) {
    return null
  }
  const duration = up.time - down.time
  if (duration < 0 || duration > 8000) return null

  const dist = Math.hypot(up.x - down.x, up.y - down.y)
  if (dist >= 6) return 'drag'

  if (
    prevClick &&
    duration <= 400 &&
    prevClick.upTime - prevClick.downTime <= 400 &&
    down.time - prevClick.upTime >= 0 &&
    down.time - prevClick.upTime <= 500 &&
    dist <= 12 &&
    Math.hypot(up.x - prevClick.x, up.y - prevClick.y) <= 12
  ) {
    return 'double-click'
  }

  return null
}

/** Verify at least one pointer sample lies near the UIA selection bounding box so
 * unrelated window drags (e.g. moving a title bar while old text remains selected)
 * do not re-trigger the toolbar on delayed UIA retry. */
export function isPointNearSelectionRect(
  points: readonly ScreenPoint[],
  selection: {
    startTop: ScreenPoint
    startBottom: ScreenPoint
    endTop: ScreenPoint
    endBottom: ScreenPoint
  },
  padX = 180,
  padY = 120
): boolean {
  const corners = [selection.startTop, selection.startBottom, selection.endTop, selection.endBottom]
  const xs = corners.map((pt) => pt.x)
  const ys = corners.map((pt) => pt.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)

  return points.some(
    (pt) =>
      isValidSelectionPoint(pt) &&
      pt.x >= minX - padX &&
      pt.x <= maxX + padX &&
      pt.y >= minY - padY &&
      pt.y <= maxY + padY
  )
}
