import { describe, expect, it } from 'vitest'
import {
  MIN_STREAM_MS_FOR_SPEED,
  createTurnMetricsAcc,
  currentFirstTokenLatencySec,
  finalizeTurnMetrics,
  formatTurnDuration,
  markTurnDispatched,
  pauseTurnStreaming,
  recordToolArgStream,
  recordTurnDelta,
  recordTurnUsage
} from './turnMetrics'

/** 400 个 ASCII 字符 ≈ 100 tokens（4 字符/token）。 */
const asciiTokens = (tokens: number): string => 'a'.repeat(tokens * 4)

describe('turnMetrics accumulator', () => {
  it('measures TTFT from request dispatch, not from user send', () => {
    const acc = createTurnMetricsAcc(0)
    // 压缩阶段耗时 800ms 不应算进首字延迟
    markTurnDispatched(acc, 800)
    markTurnDispatched(acc, 9999) // 只记录第一次
    expect(recordTurnDelta(acc, 1800, 'hi')).toBe(true)
    expect(recordTurnDelta(acc, 1900, ' there')).toBe(false)
    expect(currentFirstTokenLatencySec(acc)).toBe(1)
  })

  it('falls back to startedAt when dispatch was never marked', () => {
    const acc = createTurnMetricsAcc(1000)
    recordTurnDelta(acc, 2500, 'x')
    expect(currentFirstTokenLatencySec(acc)).toBe(1.5)
  })

  it('computes speed over actual streaming time only, excluding tool execution', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    // 第 1 轮：100ms→300ms 输出（200ms），之后工具执行 700ms 不计入
    recordTurnDelta(acc, 100, asciiTokens(50))
    pauseTurnStreaming(acc, 300)
    // 第 2 轮：1000ms→1800ms 输出（800ms）
    recordTurnDelta(acc, 1000, asciiTokens(30))
    recordTurnDelta(acc, 1400, asciiTokens(20))
    pauseTurnStreaming(acc, 1800)
    // 总计 50+30+20 = 100 tokens，输出时长 1000ms → 100 tok/s
    const summary = finalizeTurnMetrics(acc, 5000)
    expect(summary.completionTokens).toBe(100)
    expect(summary.tokenSource).toBe('estimate')
    expect(summary.generationSec).toBe(1)
    expect(summary.speedTokPerSec).toBe(100)
    // 总耗时是墙钟时间（含工具执行），与速率分母无关
    expect(summary.durationSec).toBe(5)
    expect(summary.durationStr).toBe('5.0s')
  })

  it('does not inflate estimates for many tiny stream fragments', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    // 100 个 2 字符分片 = 200 字符 → 50 tokens；逐分片 ceil 会算成 100 tokens
    for (let i = 0; i < 100; i++) recordTurnDelta(acc, 100 + i * 5, 'ab')
    const summary = finalizeTurnMetrics(acc, 1000)
    expect(summary.completionTokens).toBe(50)
  })

  it('estimates CJK text denser than ASCII', () => {
    const acc = createTurnMetricsAcc(0)
    // 20 个 CJK 字符 × 0.7 = 14 tokens
    for (let i = 0; i < 10; i++) recordTurnDelta(acc, 100 + i, '你好')
    const summary = finalizeTurnMetrics(acc, 500)
    expect(summary.completionTokens).toBe(14)
  })

  it('counts streamed tool-call arguments as output tokens and keeps streaming time running', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    recordTurnDelta(acc, 100, asciiTokens(10)) // 10 tokens 文本
    // 工具参数流：与文本同一条流，不结算时长；按 callId 取最大累计字符数
    expect(recordToolArgStream(acc, 'call-1', 400, 200)).toBe(false)
    expect(recordToolArgStream(acc, 'call-1', 1600, 600)).toBe(false) // 1600 字符 → 400 tokens
    recordToolArgStream(acc, 'call-2', 400, 700) // 400 字符 → 100 tokens
    const summary = finalizeTurnMetrics(acc, 800)
    expect(summary.completionTokens).toBe(10 + 400 + 100)
    // 生成时长连续累计：100ms→800ms = 700ms（参数流没有打断计时）
    expect(summary.generationSec).toBe(0.7)
  })

  it('treats tool-call-only output as a first token for TTFT', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    expect(recordToolArgStream(acc, 'call-1', 40, 300)).toBe(true)
    expect(currentFirstTokenLatencySec(acc)).toBe(0.3)
  })

  it('sums provider usage across multiple agent rounds', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    recordTurnDelta(acc, 100, 'hello')
    pauseTurnStreaming(acc, 300)
    recordTurnUsage(acc, 50)
    recordTurnDelta(acc, 1000, 'world')
    recordTurnUsage(acc, 70)
    const summary = finalizeTurnMetrics(acc, 3000)
    expect(summary.tokenSource).toBe('usage')
    expect(summary.completionTokens).toBe(120)
  })

  it('ignores zero/absent usage and keeps the estimate', () => {
    const acc = createTurnMetricsAcc(0)
    recordTurnDelta(acc, 100, asciiTokens(25))
    recordTurnUsage(acc, 0)
    recordTurnUsage(acc, undefined)
    const summary = finalizeTurnMetrics(acc, 1000)
    expect(summary.tokenSource).toBe('estimate')
    expect(summary.completionTokens).toBe(25)
  })

  it('omits speed when streaming was too short to measure', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    recordTurnDelta(acc, 100, asciiTokens(50))
    const summary = finalizeTurnMetrics(acc, 100 + MIN_STREAM_MS_FOR_SPEED - 100)
    expect(summary.completionTokens).toBe(50)
    expect(summary.speedTokPerSec).toBeNull()
  })

  it('is idempotent across stop + trailing usage/delta chunks', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    recordTurnDelta(acc, 100, asciiTokens(40))
    pauseTurnStreaming(acc, 600)
    recordTurnUsage(acc, 60)
    const first = finalizeTurnMetrics(acc, 1000)
    // 手动停止后尾随的分片不应改写统计
    expect(recordTurnDelta(acc, 1200, asciiTokens(999))).toBe(false)
    expect(recordToolArgStream(acc, 'late', 9999, 1200)).toBe(false)
    recordTurnUsage(acc, 999)
    const second = finalizeTurnMetrics(acc, 5000)
    expect(second).toEqual(first)
    expect(second.completionTokens).toBe(60)
  })

  it('reports no token source when nothing was streamed', () => {
    const acc = createTurnMetricsAcc(0)
    markTurnDispatched(acc, 0)
    const summary = finalizeTurnMetrics(acc, 500)
    expect(summary.tokenSource).toBeNull()
    expect(summary.completionTokens).toBe(0)
    expect(summary.firstTokenLatencySec).toBeNull()
    expect(summary.speedTokPerSec).toBeNull()
  })

  it('formats durations without producing 60-second remainders', () => {
    expect(formatTurnDuration(0.04)).toBe('0.1s')
    expect(formatTurnDuration(1.24)).toBe('1.2s')
    expect(formatTurnDuration(9.96)).toBe('10s')
    expect(formatTurnDuration(59.6)).toBe('1m')
    expect(formatTurnDuration(60)).toBe('1m')
    expect(formatTurnDuration(103.2)).toBe('1m 43s')
    expect(formatTurnDuration(119.6)).toBe('2m')
  })
})
