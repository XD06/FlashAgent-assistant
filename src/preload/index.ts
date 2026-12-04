import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import { deriveThemeCssVars, type ResolvedThemeMode, type ThemePaletteInput } from '@shared/theme'
import type {
  ActionPayload,
  AiChunkPayload,
  AiJudgeCompactRequest,
  AiJudgeCompactResult,
  AiStreamRequest,
  AiSummarizeResult,
  AppSettings,
  AskUserAnswer,
  DictEntry,
  OcrEngineProgress,
  OcrEngineStatusPayload,
  McpServerStatus,
  SelectedTextPayload,
  SettingsPatch,
  SkillInfo,
  TopicChangesPayload,
  TopicMetaPatch,
  TopicSaveResult,
  TopicSummariesResult,
  TranslateChunkPayload,
  TranslateRunRequest,
  VocabEntry
} from '@shared/types'

const api = {
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke(IPC.SettingsGet),
    getSync: (): AppSettings | null => ipcRenderer.sendSync(IPC.SettingsGetSync) ?? null,
    update: (patch: SettingsPatch): Promise<AppSettings> => ipcRenderer.invoke(IPC.SettingsUpdate, patch),
    onChanged: (callback: (settings: AppSettings) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => callback(settings)
      ipcRenderer.on(IPC.SettingsChanged, listener)
      return () => {
        ipcRenderer.off(IPC.SettingsChanged, listener)
      }
    }
  },
  selection: {
    start: (): Promise<boolean> => ipcRenderer.invoke(IPC.SelectionStart),
    stop: (): Promise<void> => ipcRenderer.invoke(IPC.SelectionStop),
    hideToolbar: (): Promise<void> => ipcRenderer.invoke(IPC.SelectionHideToolbar),
    writeClipboard: (text: string): Promise<boolean> => ipcRenderer.invoke(IPC.SelectionWriteClipboard, text),
    determineToolbarSize: (width: number): Promise<void> => ipcRenderer.invoke(IPC.SelectionDetermineToolbarSize, width),
    processAction: (payload: ActionPayload): Promise<void> => ipcRenderer.invoke(IPC.SelectionProcessAction, payload),
    getAccessibility: (): Promise<boolean> => ipcRenderer.invoke(IPC.SelectionGetAccessibility),
    requestAccessibility: (): Promise<boolean> => ipcRenderer.invoke(IPC.SelectionRequestAccessibility),
    onSelected: (callback: (payload: SelectedTextPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: SelectedTextPayload) => callback(payload)
      ipcRenderer.on(IPC.SelectionSelected, listener)
      return () => {
        ipcRenderer.off(IPC.SelectionSelected, listener)
      }
    },
    onVisibility: (callback: (visible: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, visible: boolean) => callback(visible)
      ipcRenderer.on(IPC.SelectionVisibility, listener)
      return () => {
        ipcRenderer.off(IPC.SelectionVisibility, listener)
      }
    },
    onAction: (callback: (payload: ActionPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ActionPayload) => callback(payload)
      ipcRenderer.on(IPC.SelectionProcessAction, listener)
      return () => {
        ipcRenderer.off(IPC.SelectionProcessAction, listener)
      }
    },
    onReset: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on(IPC.SelectionReset, listener)
      return () => {
        ipcRenderer.off(IPC.SelectionReset, listener)
      }
    },
    // The payload a freshly-created action/toolbar window is opened with. Read
    // synchronously during the first render so content is available before the
    // window is shown — no push/listener race, no empty-frame flash.
    getInitialAction: (): ActionPayload | null => ipcRenderer.sendSync(IPC.SelectionGetInitialAction) ?? null,
    getInitialSelection: (): SelectedTextPayload | null => ipcRenderer.sendSync(IPC.SelectionGetInitialSelection) ?? null
  },
  ai: {
    stream: (request: AiStreamRequest): Promise<void> => ipcRenderer.invoke(IPC.AiStream, request),
    abort: (requestId: string): Promise<void> => ipcRenderer.invoke(IPC.AiAbort, requestId),
    /** Queue a user note for delivery into a running request's tool loop.
     * Returns false when the request is no longer accepting injections. */
    inject: (requestId: string, text: string): Promise<boolean> => ipcRenderer.invoke(IPC.AiInject, requestId, text),
    cancelInject: (requestId: string, text: string): Promise<boolean> =>
      ipcRenderer.invoke(IPC.AiCancelInject, requestId, text),
    listModels: (providerTemplateId?: string): Promise<string[]> => ipcRenderer.invoke(IPC.AiListModels, providerTemplateId),
    testModel: (providerTemplateId?: string): Promise<{ ok: true }> =>
      ipcRenderer.invoke(IPC.AiTestModel, providerTemplateId),
    summarize: (
      text: string,
      model?: string,
      providerTemplateId?: string,
      requestId?: string
    ): Promise<AiSummarizeResult> =>
      ipcRenderer.invoke(IPC.AiSummarize, { text, model, providerTemplateId, requestId }),
    judgeCompact: (request: AiJudgeCompactRequest): Promise<AiJudgeCompactResult> =>
      ipcRenderer.invoke(IPC.AiJudgeCompact, request),
    /** Best-effort topic title from the first round; '' when naming failed. */
    nameTopic: (text: string, model?: string): Promise<string> =>
      ipcRenderer.invoke(IPC.AiNameTopic, { text, model }),
    onChunk: (callback: (payload: AiChunkPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AiChunkPayload) => callback(payload)
      ipcRenderer.on(IPC.AiChunk, listener)
      return () => {
        ipcRenderer.off(IPC.AiChunk, listener)
      }
    }
  },
  agent: {
    pickWorkingDir: (): Promise<string | null> => ipcRenderer.invoke(IPC.AgentPickWorkingDir),
    approveTool: (callId: string, approved: boolean, alwaysAllow?: boolean): Promise<boolean> =>
      ipcRenderer.invoke(IPC.AgentApproveTool, callId, approved, alwaysAllow),
    answerQuestion: (callId: string, answer: AskUserAnswer): Promise<boolean> =>
      ipcRenderer.invoke(IPC.AgentAnswerQuestion, callId, answer),
    revertTool: (callId: string): Promise<boolean> => ipcRenderer.invoke(IPC.AgentRevertTool, callId)
  },
  chat: {
    /** Returns the saved file path, or null when cancelled/failed. */
    exportMarkdown: (title: string, markdown: string): Promise<string | null> =>
      ipcRenderer.invoke(IPC.ChatExportMarkdown, { title, markdown }),
    loadTopics: (): Promise<unknown[]> => ipcRenderer.invoke(IPC.ChatLoadTopics),
    /** Sidebar metadata only; `turns` are loaded per topic on demand. */
    loadTopicSummaries: (): Promise<TopicSummariesResult> => ipcRenderer.invoke(IPC.ChatLoadTopicSummaries),
    loadTopic: (id: string): Promise<unknown | null> => ipcRenderer.invoke(IPC.ChatLoadTopic, id),
    /** Rename/pin/auto-title without sending or rewriting the topic's turns. */
    updateTopicMeta: (id: string, patch: TopicMetaPatch): Promise<boolean> =>
      ipcRenderer.invoke(IPC.ChatUpdateTopicMeta, { id, patch }),
    /** changedTopicIds narrows the write to the touched topic shards; omitted
     * means "reconcile everything" (migration, unknown callers). */
    saveTopics: (topics: unknown[], changedTopicIds?: string[]): Promise<boolean> =>
      ipcRenderer.invoke(IPC.ChatSaveTopics, { topics, changedTopicIds }),
    /** Patch channel: order + changed bodies only, never the whole history. */
    saveTopicChanges: (payload: TopicChangesPayload): Promise<TopicSaveResult> =>
      ipcRenderer.invoke(IPC.ChatSaveTopicChanges, payload)
  },
  translate: {
    /** Kick off all enabled services; results arrive via onChunk per service. */
    run: (request: TranslateRunRequest): Promise<void> =>
      ipcRenderer.invoke(IPC.TranslateRun, request),
    abort: (requestId: string): Promise<void> => ipcRenderer.invoke(IPC.TranslateAbort, requestId),
    getInitialText: (): string | null => ipcRenderer.sendSync(IPC.TranslateGetInitialText) ?? null,
    onSetText: (callback: (text: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, text: string) => callback(text)
      ipcRenderer.on(IPC.TranslateSetText, listener)
      return () => {
        ipcRenderer.off(IPC.TranslateSetText, listener)
      }
    },
    /** Fetch Youdao dictvoice audio via main (upstream blocks direct
     * hotlinking) — resolves to a data URL for `new Audio()`. */
    youdaoAudio: (url: string): Promise<string> => ipcRenderer.invoke(IPC.YoudaoAudio, url),
    onChunk: (callback: (payload: TranslateChunkPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TranslateChunkPayload) => callback(payload)
      ipcRenderer.on(IPC.TranslateChunk, listener)
      return () => {
        ipcRenderer.off(IPC.TranslateChunk, listener)
      }
    }
  },
  tts: {
    /** Synthesize speech for the given text; resolves to an audio/mpeg data URL. */
    synthesize: (text: string): Promise<string> => ipcRenderer.invoke(IPC.TtsSynthesize, text),
    /** Unified speech playback (main-managed hidden player) — used by the
     * selection toolbar and type-in speak actions. */
    play: (text: string): Promise<boolean> => ipcRenderer.invoke(IPC.TtsPlay, text),
    stopPlayback: (): Promise<void> => ipcRenderer.invoke(IPC.TtsStopPlayback)
  },
  vocabulary: {
    list: (): Promise<VocabEntry[]> => ipcRenderer.invoke(IPC.VocabList),
    add: (dict: DictEntry): Promise<boolean> => ipcRenderer.invoke(IPC.VocabAdd, dict),
    remove: (word: string): Promise<boolean> => ipcRenderer.invoke(IPC.VocabRemove, word),
    clear: (): Promise<void> => ipcRenderer.invoke(IPC.VocabClear),
    /** Save all words as Markdown via a save dialog; returns the path or null. */
    exportFile: (): Promise<string | null> => ipcRenderer.invoke(IPC.VocabExport)
  },
  memory: {
    open: (): Promise<string> => ipcRenderer.invoke(IPC.MemoryOpen),
    openProject: (workingDir: string): Promise<string> => ipcRenderer.invoke(IPC.MemoryOpenProject, workingDir)
  },
  ext: {
    status: (): Promise<{ skills: SkillInfo[]; mcp: McpServerStatus[] }> => ipcRenderer.invoke(IPC.ExtStatus),
    openSkillsDir: (): Promise<string> => ipcRenderer.invoke(IPC.ExtOpenSkillsDir),
    linkSkillDir: (): Promise<{ ok: boolean; name?: string; error?: string } | null> =>
      ipcRenderer.invoke(IPC.ExtLinkSkillDir),
    unlinkSkillDir: (dir: string): Promise<void> => ipcRenderer.invoke(IPC.ExtUnlinkSkillDir, dir),
    reconnectMcp: (id: string): Promise<void> => ipcRenderer.invoke(IPC.ExtMcpReconnect, id)
  },
  network: {
    testProxy: (
      proxyUrl: string
    ): Promise<{ ok: boolean; latencyMs?: number; via: 'manual' | 'system' | 'direct'; error?: string }> =>
      ipcRenderer.invoke(IPC.ProxyTest, proxyUrl)
  },

  ocr: {
    /** Engine availability: system helper + optional paddle pack state. */
    engineStatus: (): Promise<OcrEngineStatusPayload> => ipcRenderer.invoke(IPC.OcrEngineStatus),
    /** Download the high-accuracy engine pack; progress via onEngineProgress. */
    downloadEngine: (): Promise<boolean> => ipcRenderer.invoke(IPC.OcrEngineDownload),
    cancelEngineDownload: (): Promise<boolean> => ipcRenderer.invoke(IPC.OcrEngineDownloadCancel),
    /** Unload and remove the downloaded engine pack. */
    deleteEngine: (): Promise<boolean> => ipcRenderer.invoke(IPC.OcrEngineDelete),
    onEngineProgress: (callback: (progress: OcrEngineProgress) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: OcrEngineProgress) => callback(progress)
      ipcRenderer.on(IPC.OcrEngineProgress, listener)
      return () => {
        ipcRenderer.off(IPC.OcrEngineProgress, listener)
      }
    },
    onEngineChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on(IPC.OcrEngineChanged, listener)
      return () => {
        ipcRenderer.off(IPC.OcrEngineChanged, listener)
      }
    }
  },

  windowControls: {
    close: (): Promise<void> => ipcRenderer.invoke(IPC.WindowClose),
    minimize: (): Promise<void> => ipcRenderer.invoke(IPC.WindowMinimize),
    pin: (pinned: boolean): Promise<void> => ipcRenderer.invoke(IPC.WindowPin, pinned),
    /** Grow/shrink the window to the given content height (main clamps it). */
    adjustHeight: (contentHeight: number): Promise<void> => {
      ipcRenderer.sendSync(IPC.WindowAdjustHeight, contentHeight)
      return Promise.resolve()
    }
  },
  app: {
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke(IPC.OpenExternal, url),
    getSystemAccentColor: (): Promise<string> => ipcRenderer.invoke(IPC.AppSystemAccentGet),
    getSystemAccentColorSync: (): string | null => ipcRenderer.sendSync(IPC.AppSystemAccentGetSync) ?? null,
    onSystemAccentColorChanged: (callback: (color: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, color: string) => callback(color)
      ipcRenderer.on(IPC.AppSystemAccentChanged, listener)
      return () => {
        ipcRenderer.off(IPC.AppSystemAccentChanged, listener)
      }
    },
    resolveThemeVars: (
      input: ThemePaletteInput,
      resolvedMode: ResolvedThemeMode,
      systemAccentColor?: string
    ): Record<string, string> => deriveThemeCssVars(input, resolvedMode, systemAccentColor)
  },
  screenshot: {
    start: (): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotStart),
    overlayReady: (): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotOverlayReady),
    overlayConfirm: (payload: {
      displayId: number
      x: number
      y: number
      width: number
      height: number
      viewportWidth: number
      viewportHeight: number
      action: 'explain' | 'save' | 'copy' | 'pin' | 'ocr' | 'translate'
      imageDataUrl?: string
    }): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotOverlayConfirm, payload),
    overlayCancel: (): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotOverlayCancel),
    save: (dataUrl: string): Promise<boolean> => ipcRenderer.invoke(IPC.ScreenshotSave, dataUrl),
    copy: (dataUrl: string): Promise<boolean> => ipcRenderer.invoke(IPC.ScreenshotCopy, dataUrl),
    pin: (dataUrl: string): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotPin, dataUrl),
    pinZoom: (deltaY: number): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotPinZoom, deltaY),
    pinMove: (dx: number, dy: number): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotPinMove, dx, dy),
    pinMenu: (): Promise<void> => ipcRenderer.invoke(IPC.ScreenshotPinMenu),
    onOverlayInit: (callback: (payload: { imageDataUrl: string; displayId: number; width: number; height: number; imageWidth: number; imageHeight: number }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { imageDataUrl: string; displayId: number; width: number; height: number; imageWidth: number; imageHeight: number }) => callback(payload)
      ipcRenderer.on(IPC.ScreenshotOverlayInit, listener)
      return () => {
        ipcRenderer.off(IPC.ScreenshotOverlayInit, listener)
      }
    },
    onPinInit: (callback: (payload: { imageDataUrl: string; width: number; height: number }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { imageDataUrl: string; width: number; height: number }) => callback(payload)
      ipcRenderer.on(IPC.ScreenshotPinInit, listener)
      return () => {
        ipcRenderer.off(IPC.ScreenshotPinInit, listener)
      }
    }
  }
}

contextBridge.exposeInMainWorld('assistantLite', api)

export type AssistantLiteApi = typeof api
