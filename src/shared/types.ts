export type TriggerMode = 'selected' | 'shortcut'
/** Clipboard fallback strategy when UIA/IAccessible cannot read the selection.
 * - 'off': Accessibility APIs only (never sends Ctrl+Insert / Ctrl+C).
 * - 'compat': Clipboard fallback only for curated safe browsers, chat, doc & PDF readers.
 * - 'all': Clipboard fallback for all apps except terminals, shells, desktop shell, and FlashAgent itself. */
export type ClipboardFallbackMode = 'off' | 'compat' | 'all'
export type FilterMode = 'default' | 'whitelist' | 'blacklist'
/** Windows shell for agent run_command: auto = Git Bash if installed, else PowerShell.
 * 'pwsh' = PowerShell 7+ (separate pwsh.exe); 'powershell' = built-in Windows PowerShell 5. */
export type CommandShell = 'auto' | 'gitbash' | 'pwsh' | 'powershell' | 'cmd'
export type ActionType = 'copy' | 'search' | 'prompt' | 'speak'
export type AppLanguage = 'zh-CN' | 'en'
/** OCR engine for the screenshot "copy text" action. 'system' = built-in
 * Windows.Media.Ocr helper (zero download, fastest); 'paddle' = offline
 * high-accuracy PP-OCR engine. */
export type OcrEngineId = 'system' | 'paddle'
export type ThemeMode = 'system' | 'light' | 'dark'
export type ColorStyle = 'vivid' | 'tinted' | 'soft' | 'monochrome'
export type ChatColorMode = 'semantic' | 'theme' | 'minimal'
export type ProviderApiType = 'openai' | 'anthropic'
/** 'on' lets the model use its default; other values request explicit reasoning control. */
export type ReasoningMode = 'on' | 'off' | 'low' | 'medium' | 'high'

export interface ProviderSettings {
  apiType: ProviderApiType
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  /** Default reasoning behavior for chat and actions without an override. */
  reasoning: ReasoningMode
}

export interface ProviderTemplate {
  id: string
  name: string
  provider: ProviderSettings
}

export interface ShortcutSettings {
  toggleAssistant: string
  processSelection: string
  captureScreen: string
  chat: string
  /** Global shortcut that opens the quick-translate window. */
  translate: string
}

/** Built-in quick-translate services, all key-free except optional AI LLM translation. */
export type TranslateServiceId =
  | 'microsoft'
  | 'iciba'
  | 'icibaDict'
  | 'youdaoDict'
  | 'tencent'
  | 'yandex'
  | 'deeplx'
  | 'ai'

export interface TranslateServiceConfig {
  id: TranslateServiceId
  enabled: boolean
}

export interface TranslateSettings {
  /** Enabled services run in parallel; results render in this order. */
  services: TranslateServiceConfig[]
  /** DeepLX-compatible base URL (POST {base}/v1/translate, LibreTranslate format). */
  deeplxEndpoint: string
  /** Tencent Transmart shared client_key override. Empty = built-in default
   * (the key is validated server-side and can be rotated by Tencent). */
  tencentClientKey: string
  /** Optional provider template id for the built-in AI LLM translation service.
   * Empty = follow the active provider. */
  aiProviderTemplateId?: string
  /** Optional model override for the built-in AI LLM translation service.
   * Empty = use the target provider's configured model. */
  aiModel?: string
  /** Reasoning intensity for the built-in AI LLM translation service. Defaults to 'off'. */
  aiReasoning?: ReasoningMode
  /** Optional sampling temperature override (0–2) for AI translation.
   * Undefined = follow the target provider's temperature. */
  aiTemperature?: number
  /** Optional custom translation prompt template (supports {{to}}, {{from}}, {{text}}).
   * Empty = built-in professional translator prompt. */
  aiPromptTemplate?: string
}

export type TtsServiceId = 'openai' | 'mimo'

export interface TtsSettings {
  /** Speech synthesis provider: 'openai' (Edge-TTS / OpenAI compatible) or 'mimo' (Xiaomi MiMo). */
  service: TtsServiceId
  /** OpenAI-compatible /v1/audio/speech endpoint. */
  endpoint: string
  /** Edge TTS voice, e.g. zh-CN-XiaoxiaoNeural. */
  voice: string
  /** 0.5 – 2.0. */
  speed: number
  /** -50 – 50 (used by Edge TTS). */
  pitch: number
  /** Xiaomi MiMo API Key from platform.xiaomimimo.com. */
  mimoApiKey: string
  /** Xiaomi MiMo model ID, defaults to mimo-v2.5-tts. */
  mimoModel: string
  /** Xiaomi MiMo preset voice, defaults to 冰糖. */
  mimoVoice: string
}

export type McpTransport = 'stdio' | 'http'

/** One configured MCP server. stdio spawns a local process; http connects to
 * a remote endpoint (Streamable HTTP with SSE fallback). */
export interface McpServerConfig {
  id: string
  name: string
  transport: McpTransport
  /** stdio: full command line, e.g. "npx -y @modelcontextprotocol/server-everything". */
  command?: string
  /** stdio: extra environment variables, one KEY=VALUE per line. */
  env?: string
  /** http: server URL. */
  url?: string
  /** Whether the server stays connected and its tools are available to Agent. */
  enabled: boolean
}

/** Connection status snapshot for the extensions panel. */
export interface McpServerStatus {
  id: string
  name: string
  state: 'connecting' | 'connected' | 'error' | 'disabled'
  error?: string
  toolNames: string[]
}

/** A skill discovered under userData/skills/<dir>/SKILL.md, or a linked
 * external folder (reused in place, not copied). */
export interface SkillInfo {
  id: string
  name: string
  description: string
  file: string
  enabled: boolean
  /** True when the skill lives outside the skills dir (linked folder). */
  linked?: boolean
}

export interface ActionItem {
  id: string
  name: string
  enabled: boolean
  icon: string
  type: ActionType
  promptTemplate?: string
  searchUrlTemplate?: string
  /** Provider template to use for this action. Empty/undefined = follow the active provider. */
  providerTemplateId?: string
  /** Override the provider's model for this action. Empty/undefined = provider default. */
  model?: string
  /** Reasoning behavior for this action. Defaults to 'on' (model default). */
  reasoning?: ReasoningMode
  /** Whether web search is enabled for this action. Undefined = follow global setting. */
  webSearch?: boolean
  /** Optional global shortcut that opens a type-in window for this action. */
  shortcut?: string
}

export interface AppSettings {
  language: AppLanguage
  theme: ThemeMode
  pureBlack: boolean
  /** Hex '#rrggbb' seed color for theme palette, or null to follow the OS accent color. */
  primaryColor: string | null
  /** User swatch list ('#rrggbb' hex strings) shown in theme appearance settings. */
  primaryColors: string[]
  colorStyle: ColorStyle
  /** How chat links, user bubbles, and Agent tool icons/labels use color. */
  chatColorMode: ChatColorMode
  enabled: boolean
  triggerMode: TriggerMode
  clipboardFallbackMode: ClipboardFallbackMode
  compactToolbar: boolean
  followToolbar: boolean
  rememberWindowSize: boolean
  autoClose: boolean
  autoPin: boolean
  actionWindowWidth: number
  actionWindowHeight: number
  chatWindowWidth?: number
  chatWindowHeight?: number
  translateWindowWidth?: number
  translateWindowHeight?: number
  fontFamily: string
  fontSize: number
  autoLaunch: boolean
  filterMode: FilterMode
  filterList: string[]
  provider: ProviderSettings
  providerTemplates: ProviderTemplate[]
  activeProviderTemplateId: string
  webSearchEnabled: boolean
  /** Manual proxy URL (http/https). Empty = follow system proxy, else direct. */
  proxyUrl: string
  /** Model used to compress long chat history. Empty = current chat model. */
  compressModel: string
  /** Chat context attention budget in tokens; hard compaction triggers at 85%
   * (soft smart check starts at 65% when smartAutoCompact is enabled). */
  contextWindowTokens: number
  /** Enable smart pre-send compaction check at soft watermark / task boundaries. */
  smartAutoCompact: boolean
  /** Model used for screenshot AI vision. Empty = current chat model. */
  visionModel: string
  /** Engine used by the screenshot "copy text" action (see OcrEngineId). */
  ocrEngine: OcrEngineId
  /** Full-access mode: agent tools run without per-call approval; dangerous
   * commands still pause for confirmation and forbidden ones are blocked. */
  agentFullAccess: boolean
  /** Shell used by the agent's run_command tool on Windows. 'auto' prefers
   * Git Bash and falls back to PowerShell; ignored on macOS/Linux (bash). */
  commandShell: CommandShell
  shortcuts: ShortcutSettings
  actions: ActionItem[]
  /** Quick-translate window: built-in services and target config. */
  translate: TranslateSettings
  /** Speech synthesis for the translate window (input and results). */
  tts: TtsSettings
  /** Vocabulary book (生词本) behavior. */
  vocabulary: {
    /** Auto-record English words looked up in the translate window. */
    autoRecord: boolean
  }
  mcpServers: McpServerConfig[]
  /** Skills the user switched off; newly discovered skills default to on. */
  disabledSkills: string[]
  /** External folders reused as skills in place (each contains a SKILL.md). */
  linkedSkillDirs: string[]
}

export interface SelectedTextPayload {
  text: string
  programName?: string
  isFullscreen?: boolean
}

export interface ActionPayload {
  action: ActionItem
  selectedText: string
  isFullscreen?: boolean
  /** 'selection' runs immediately on selectedText; 'input' opens a type-in box first. */
  mode?: 'selection' | 'input'
  /** Optional image data URLs (e.g. screenshot vision) attached to the first user turn. */
  images?: string[]
  /** Fresh per-open session token so warm window reuse remounts with clean state. */
  sessionId?: string
}

/** One settled tool call from an earlier turn, replayed cross-turn. Kept
 * embedded in its assistant AiMessageInput (instead of separate messages)
 * so truncation and merging can never split a call from its result — the
 * protocol client expands the trace into native tool-call/tool-result
 * messages per API type. */
export interface ToolTraceEntry {
  /** Renderer-side call id — stable and unique across requests (provider
   * ids like "call_0" can collide between separate model requests). */
  id: string
  name: string
  /** Full arguments JSON as executed (bulk string values elided at source,
   * JSON stays valid). */
  argsJson: string
  /** Result text with the `[tool: … → status]` identity first line — capped
   * output, error message, or a rejection/omission note. */
  result: string
}

export interface AiMessageInput {
  role: 'user' | 'assistant'
  text: string
  images?: string[]
  /** Assistant only: tool calls that actually executed in that turn. The
   * protocol client replays them as native tool messages (grounded history
   * that looks like real tool use, not narration). */
  toolTrace?: ToolTraceEntry[]
}

export interface AiStreamRequest {
  requestId: string
  /** Stable id for one user task round: from this user message until the next. */
  taskRoundId?: string
  prompt?: string
  messages?: AiMessageInput[]
  systemPrompt?: string
  /** Resolve the provider from this template instead of the active one. */
  providerTemplateId?: string
  /** Override the provider's model for this request. */
  model?: string
  /** Force web search regardless of the model's decision. */
  forceSearch?: boolean
  /** Reasoning behavior for this request. Defaults to 'on' (model default). */
  reasoning?: ReasoningMode
  /** Enable the local mini-agent tools (file read/write/edit, shell commands). */
  agentMode?: boolean
  /** Base directory for relative paths and command cwd in agent mode. */
  workingDir?: string
  /** Inject long-term memory (global memory.md + workspace AGENTS.md). */
  useMemory?: boolean
  /** Include chat-window extensions: enabled MCP tools and the skills list. */
  useExtensions?: boolean
}

export type AgentToolState =
  | 'streaming'
  | 'queued'
  | 'pending-approval'
  | 'awaiting-input'
  | 'running'
  | 'done'
  | 'error'
  | 'rejected'
  | 'reverted'

export interface TodoItem {
  id?: string
  text: string
  status: 'pending' | 'in_progress' | 'completed'
}

export interface AskUserOption {
  label: string
  description?: string
  recommended?: boolean
}

export interface AskUserPrompt {
  question: string
  options: AskUserOption[]
  multiSelect: boolean
  allowCustom: boolean
  placeholder?: string
}

export interface AskUserAnswer {
  answered: boolean
  selectedOptions?: string[]
  customText?: string
}

/** A tool invocation surfaced to the renderer as part of the AI stream. */
export interface AgentToolEvent {
  callId: string
  toolName: string
  /** Short human-readable summary of the arguments (path, command, ...). */
  summary: string
  /** Full arguments JSON (bulk string values elided) — persisted so later
   * sends can replay the call natively via ToolTraceEntry. */
  argsJson?: string
  state: AgentToolState
  /** Truncated result or error text once the call finished. */
  result?: string
  /** For run_command: rolling live output while the command is running. */
  liveOutput?: string
  /** For write/edit: proposed old/new content so the UI can render a diff. */
  oldText?: string
  newText?: string
  /** For todo_list: updated task items to show in the UI checklist pill. */
  todoList?: TodoItem[]
  /** For ask_user: structured question & options surfaced to the user. */
  askUser?: AskUserPrompt
  /** For ask_user: settled answer from the user for transcript display. */
  askUserAnswer?: AskUserAnswer
  /** For streaming tool calls: number of characters received so far in the stream. */
  streamingCharCount?: number
}

export interface AiChunkPayload {
  requestId: string
  /** 'injected' confirms a queued user note was delivered into the running
   * tool loop — `text` carries the note verbatim. 'notice' surfaces transient
   * loop-level notices (e.g. mid-run context compaction) without touching reply text. */
  type: 'delta' | 'done' | 'error' | 'status' | 'reasoning' | 'tool' | 'injected' | 'usage' | 'context' | 'notice'
  text?: string
  reasoning?: string
  error?: string
  tool?: AgentToolEvent
  /** Real token usage reported by the provider for the latest model request
   * — promptTokens is the actual size of the context that was sent. */
  usage?: { promptTokens: number; completionTokens: number }
  /** Content-free estimate emitted before each provider request. */
  context?: ContextMeasurement & { taskRoundId?: string; modelRequestIndex: number }
}

export type SettingsPatch = Partial<Omit<AppSettings, 'provider' | 'shortcuts'>> & {
  provider?: Partial<ProviderSettings>
  shortcuts?: Partial<ShortcutSettings>
}

export interface TranslateRunRequest {
  requestId: string
  text: string
  /** Source language code ('auto' allowed); shared/translate LANGUAGES codes. */
  from: string
  to: string
  /** Optional subset of enabled service ids to run (e.g. ['ai'] on live model switch). */
  serviceIds?: TranslateServiceId[]
  /** Per-window override for the AI translation service (does not mutate saved settings). */
  aiOverride?: { providerTemplateId?: string; model?: string }
}

export interface TranslateChunkPayload {
  requestId: string
  serviceId: TranslateServiceId
  state: 'delta' | 'done' | 'error'
  /** Translated text (state=done or delta fragment when state=delta). */
  text?: string
  /** Actual model id used by the service (e.g. 'ai'). */
  model?: string
  /** Dictionary entry for a dictionary service (icibaDict / youdaoDict). */
  dict?: DictEntry
  /** Whether the word is already in the vocabulary book (dict chunks only). */
  vocabSaved?: boolean
  /** True when auto-record actually inserted the word on this lookup —
   * lets the renderer show the save toast for the automatic path. */
  vocabJustSaved?: boolean
  /** Language detected by the service (e.g. 'en'), when it reports one. */
  detected?: string
  error?: string
  elapsedMs?: number
}

/** One dictionary pronunciation (uk/us phonetics or zh pinyin). */
export interface DictPhonetic {
  label: 'uk' | 'us' | 'zh'
  phonetic: string
  audioUrl: string
}

/** iciba dictionary lookup result for a single word. */
/** A dictionary phrase (词组) — en term with its Chinese gloss. */
export interface DictPhrase {
  en: string
  zh: string
}

/** A bilingual example sentence (双语例句). audioUrl is the upstream voice
 * for the original recording, when the service provides one. */
export interface DictSentence {
  en: string
  zh: string
  source?: string
  audioUrl?: string
}

/** One part-of-speech row of a dictionary card. audioUrl carries the
 * upstream voice for this sense (Youdao zh→en senses), when provided. */
export interface DictMeaning {
  partOfSpeech: string
  means: string[]
  audioUrl?: string
}

export interface DictEntry {
  word: string
  phonetics: DictPhonetic[]
  meanings: DictMeaning[]
  exchange: {
    plurals?: string[]
    pastTense?: string[]
    pastParticiple?: string[]
    presentParticiple?: string[]
    thirdPersonSingular?: string[]
    comparative?: string[]
    superlative?: string[]
  }
  /** Common phrases (Youdao phrs); absent on services that don't provide them. */
  phrases?: DictPhrase[]
  /** Bilingual example sentences (Youdao blng, first two); absent when unknown. */
  sentences?: DictSentence[]
}

/** One saved vocabulary word (生词本). Snapshot of the dict data at save time
 * so the detail view works offline. */
export interface VocabEntry {
  word: string
  addedAt: number
  phonetics: DictPhonetic[]
  meanings: DictMeaning[]
  exchange: DictEntry['exchange']
}
import type { ContextMeasurement } from './contextMeter'

/** State of the optional high-accuracy OCR engine pack (see main/ocr/enginePack). */
export interface OcrEnginePackState {
  installed: boolean
  /** Unpacked size on disk in bytes, when known. */
  bytes: number | null
}

export type OcrEngineProgress =
  | { phase: 'download'; index: number; count: number; name: string; receivedBytes: number; totalBytes: number | null }
  | { phase: 'extract'; index: number; count: number; name: string }

export interface OcrEngineStatusPayload {
  /** Windows system OCR helper availability (csc + WinRT metadata present). */
  systemAvailable: boolean
  /** Installed recognizer tags; empty when unavailable or unknown. */
  systemLanguages: string[]
  paddle: OcrEnginePackState
  downloading: boolean
  progress: OcrEngineProgress | null
}

/** Incremental chat-history save: the new sidebar order plus only the topic
 * bodies whose content changed. The main process keeps untouched shards. */
export interface TopicChangesPayload {
  order: string[]
  upserts: unknown[]
}

export interface TopicSaveResult {
  ok: boolean
  /** The main process cannot apply this patch (legacy layout or missing body);
   * the renderer should retry once with the full saveTopics array. */
  needsFull?: boolean
}

/** Startup payload for the chat sidebar: topic metadata only, no `turns`.
 * `bodiesLoaded` is true only for the legacy single-file layout, where the
 * whole history necessarily arrives in one read. */
export interface TopicSummariesResult {
  topics: unknown[]
  bodiesLoaded: boolean
}

/** Metadata-only patch applied to a shard without transferring its turns. */
export interface TopicMetaPatch {
  title?: string
  customTitle?: boolean
  aiTitle?: boolean
  isPinned?: boolean
}

export interface AiSummarizeRequest {
  /** Optional request id so `ai.abort(requestId)` cancels an in-flight summarization. */
  requestId?: string
  text: string
  model?: string
  providerTemplateId?: string
}

export interface AiSummarizeResult {
  doc: string
  usedModel: string
  fellBack: boolean
  fallbackReason?: string
}

export interface AiJudgeCompactRoundDigest {
  roundIndex: number
  summary: string
}

export interface AiJudgeCompactRequest {
  requestId?: string
  providerTemplateId?: string
  model?: string
  usageRatio: number
  phaseHint: string
  todoProgress?: string
  candidates: AiJudgeCompactRoundDigest[]
  nextUserMessage: string
}

export interface AiJudgeCompactResult {
  decision: 'compact_now' | 'defer'
  keepRoundIndexes: number[]
  reason?: string
  usedModel?: string
  fellBack?: boolean
}
