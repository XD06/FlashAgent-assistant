/** 一轮对话的性能统计累加器（纯数据 + 纯函数，便于单测）。
 *
 * 统计口径（修复「数字不可靠」的根因）：
 * - 总计耗时：从用户发送到本轮结束（含上下文压缩与工具执行），反映用户体感。
 * - TTFT：从请求真正发出（压缩完成后）到首个输出分片（文本 / 思考 / 工具调用参数），
 *   之前从「发送」起算，会把压缩模型的耗时算进首字延迟。
 * - 输出速率：累计输出 token ÷ 模型实际流式输出时长（跨工具轮次累加，含工具调用
 *   参数的流式生成时段）。之前用「整轮墙钟时间」做分母，工具执行/等待审批/压缩的
 *   时间全被当成生成时间，长任务会出现「222 tok / 1m43s = 2 tok/s」这种失真数字。
 * - token：优先累加各轮 provider usage 的 completionTokens（agent 多轮请求每轮都会
 *   回报一次，之前只保留最后一轮，导致词数被低估）；没有 usage 时按累计字符估算——
 *   文本按 CJK/非 CJK 分别计数后一次性向上取整，工具调用参数按各 callId 的最大字符数
 *   估算，避免「逐分片 ceil」把短分片各自进位成 1 token 造成成倍虚高。
 */

/** 流式输出时长低于该阈值时无法可靠估算速率（例如非流式一次性返回）。 */
export const MIN_STREAM_MS_FOR_SPEED = 500

/** 与 shared/contextMeter.ts 保持一致的 CJK 密度系数。 */
export const CJK_TOKENS_PER_CHAR = 0.7
const CJK_RE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/g

export interface TurnMetricsAcc {
  /** 用户发送时间（总计耗时基线）。 */
  startedAt: number
  /** 请求真正发出的时间（TTFT 基线）。 */
  dispatchedAt: number | null
  firstTokenAt: number | null
  endedAt: number | null
  /** 各轮 provider usage 的 completionTokens 累加。 */
  usageTokens: number
  hasUsage: boolean
  /** 无 usage 时累计的流式文本字符数（CJK 与其余字符分开统计）。 */
  streamedCjkChars: number
  streamedOtherChars: number
  /** 无 usage 时按 callId 记录的工具调用参数最大字符数（参数同样是模型输出）。 */
  toolArgChars: Map<string, number>
  /** 已累计的模型流式输出时长（毫秒）。 */
  streamingMs: number
  /** 当前正在流式输出时的起点；null 表示当前没有在输出。 */
  streamingSince: number | null
}

export interface TurnMetricsSummary {
  durationSec: number
  durationStr: string
  firstTokenLatencySec: number | null
  completionTokens: number
  tokenSource: 'usage' | 'estimate' | null
  speedTokPerSec: number | null
  /** 模型实际输出时长（秒）。 */
  generationSec: number
}

export function createTurnMetricsAcc(startedAt: number): TurnMetricsAcc {
  return {
    startedAt,
    dispatchedAt: null,
    firstTokenAt: null,
    endedAt: null,
    usageTokens: 0,
    hasUsage: false,
    streamedCjkChars: 0,
    streamedOtherChars: 0,
    toolArgChars: new Map(),
    streamingMs: 0,
    streamingSince: null
  }
}

/** 请求真正发出时调用（压缩/准备阶段之后）。只记录第一次。 */
export function markTurnDispatched(acc: TurnMetricsAcc, at: number): void {
  if (acc.dispatchedAt === null) acc.dispatchedAt = at
}

/** 首 token / 恢复输出时打开流式计时窗口。 */
function beginStreaming(acc: TurnMetricsAcc, at: number): boolean {
  let first = false
  if (acc.firstTokenAt === null) {
    acc.firstTokenAt = at
    first = true
  }
  if (acc.streamingSince === null) acc.streamingSince = at
  return first
}

/** 记录一个非空流式文本/思考分片；返回 true 表示这是本轮首个输出。 */
export function recordTurnDelta(acc: TurnMetricsAcc, at: number, text: string): boolean {
  if (acc.endedAt !== null) return false
  const first = beginStreaming(acc, at)
  if (text) {
    const cjk = text.match(CJK_RE)?.length ?? 0
    acc.streamedCjkChars += cjk
    acc.streamedOtherChars += text.length - cjk
  }
  return first
}

/** 记录工具调用参数的流式生成（state === 'streaming'）。工具调用参数也是模型输出：
 *  它既延长「模型输出时长」，在无 usage 时也计入估算 token。
 *  `totalChars` 是该 callId 目前累计收到的参数字符数（非增量）。 */
export function recordToolArgStream(
  acc: TurnMetricsAcc,
  callId: string,
  totalChars: number,
  at: number
): boolean {
  if (acc.endedAt !== null) return false
  const first = beginStreaming(acc, at)
  if (Number.isFinite(totalChars) && totalChars > (acc.toolArgChars.get(callId) ?? 0)) {
    acc.toolArgChars.set(callId, totalChars)
  }
  return first
}

/** 流式输出被打断（工具执行、状态通知、轮次结束等）时结算当前输出时长。 */
export function pauseTurnStreaming(acc: TurnMetricsAcc, at: number): void {
  if (acc.streamingSince === null) return
  acc.streamingMs += Math.max(0, at - acc.streamingSince)
  acc.streamingSince = null
}

/** 累加某一轮 provider usage 的 completionTokens（多轮 agent 请求逐轮求和）。 */
export function recordTurnUsage(acc: TurnMetricsAcc, completionTokens: number | undefined): void {
  // 收尾之后（手动停止 + 尾随 usage 分片）不再改写统计，保证结果幂等。
  if (acc.endedAt !== null) return
  if (typeof completionTokens !== 'number' || !Number.isFinite(completionTokens) || completionTokens <= 0) return
  acc.hasUsage = true
  acc.usageTokens += completionTokens
}

export function currentFirstTokenLatencySec(acc: TurnMetricsAcc): number | null {
  if (acc.firstTokenAt === null) return null
  const baseline = acc.dispatchedAt ?? acc.startedAt
  return Math.max(0, Number(((acc.firstTokenAt - baseline) / 1000).toFixed(1)))
}

export function formatTurnDuration(totalSec: number): string {
  const sec = Math.max(0.1, totalSec)
  // 先按 0.1s 精度判定，避免 9.96s 显示成 "10.0s"。
  if (sec < 9.95) return `${sec.toFixed(1)}s`
  // 先四舍五入到整秒再拆分，避免 119.6s 显示成 "1m 60s"。
  const rounded = Math.round(sec)
  if (rounded < 60) return `${rounded}s`
  const m = Math.floor(rounded / 60)
  const s = rounded % 60
  return s === 0 ? `${m}m` : `${m}m ${s}s`
}

/** 无 usage 时的估算：累计字符一次性取整，避免逐分片进位虚高。 */
function estimateStreamedTokens(acc: TurnMetricsAcc): number {
  const textTokens = Math.ceil(acc.streamedCjkChars * CJK_TOKENS_PER_CHAR + acc.streamedOtherChars / 4)
  let toolTokens = 0
  // 只有参数字符数（无法区分 CJK），按 4 字符/token 保守估算。
  for (const chars of acc.toolArgChars.values()) toolTokens += Math.ceil(chars / 4)
  return textTokens + toolTokens
}

/** 收尾并产出展示用快照。幂等：重复调用（手动停止 + 随后的 done 分片）结果一致。 */
export function finalizeTurnMetrics(acc: TurnMetricsAcc, endedAt: number): TurnMetricsSummary {
  if (acc.endedAt === null) {
    pauseTurnStreaming(acc, endedAt)
    acc.endedAt = endedAt
  }
  const end = acc.endedAt
  const durationSec = Math.max(0.1, (end - acc.startedAt) / 1000)

  const firstTokenLatencySec = currentFirstTokenLatencySec(acc)

  const estimatedTokens = estimateStreamedTokens(acc)
  const tokenSource: TurnMetricsSummary['tokenSource'] =
    acc.hasUsage && acc.usageTokens > 0 ? 'usage' : estimatedTokens > 0 ? 'estimate' : null
  const completionTokens =
    tokenSource === 'usage' ? acc.usageTokens : tokenSource === 'estimate' ? estimatedTokens : 0

  const generationSec = acc.streamingMs / 1000
  const speedTokPerSec =
    completionTokens > 0 && acc.streamingMs >= MIN_STREAM_MS_FOR_SPEED
      ? Math.round(completionTokens / generationSec)
      : null

  return {
    durationSec,
    durationStr: formatTurnDuration(durationSec),
    firstTokenLatencySec,
    completionTokens,
    tokenSource,
    speedTokPerSec,
    generationSec: Number(generationSec.toFixed(1))
  }
}
