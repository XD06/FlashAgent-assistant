import { describe, expect, it } from 'vitest'
import type { AgentToolEvent } from '@shared/types'
import {
  aggregateEventDiffStats,
  getTurnProcessFold,
  hasInteractiveToolPrompt,
  shouldAutoExpandToolRowDetail,
  shouldAutoOpenToolGroup,
  summarizeProcessFold,
  type TurnBlock
} from './turnCollapse'

function makeTool(overrides: Partial<AgentToolEvent> = {}): AgentToolEvent {
  return {
    callId: overrides.callId ?? 'call-1',
    toolName: overrides.toolName ?? 'run_command',
    summary: overrides.summary ?? 'echo hi',
    state: overrides.state ?? 'done',
    ...overrides
  }
}

describe('getTurnProcessFold', () => {
  it('folds a multi-step settled agent turn while keeping the final conclusion visible', () => {
    const blocks: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'thinking', text: 'Check port first.' },
      { kind: 'text', text: '端口空闲，启动服务。' },
      { kind: 'tools', events: [makeTool({ callId: 'c2' }), makeTool({ callId: 'c3' })] },
      { kind: 'thinking', text: 'Inspect logs.' },
      { kind: 'text', text: '结论：本地代码已是最新。' }
    ]

    const fold = getTurnProcessFold(blocks, false, false)
    expect(fold).not.toBeNull()
    expect(fold?.prefix).toHaveLength(5)
    expect(fold?.tail).toEqual([{ kind: 'text', text: '结论：本地代码已是最新。' }])

    const zh = summarizeProcessFold(fold!.prefix, true)
    expect(zh.toolCount).toBe(3)
    expect(zh.thinkingCount).toBe(2)
    expect(zh.failedCount).toBe(0)
    expect(zh.label).toBe('已完成 · 3 项操作 · 2 轮思考')

    const en = summarizeProcessFold(fold!.prefix, false)
    expect(en.failedCount).toBe(0)
    expect(en.label).toBe('Done · 3 actions · 2 thoughts')
  })

  it('folds two sequential tool groups before the final answer', () => {
    const blocks: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1', toolName: 'read_file' })] },
      {
        kind: 'tools',
        events: [makeTool({ callId: 'c2', toolName: 'edit_file', oldText: 'a\nb', newText: 'a\nc\nd' })]
      },
      { kind: 'text', text: 'Done updating file.' }
    ]

    const fold = getTurnProcessFold(blocks, false, false)
    expect(fold).not.toBeNull()
    expect(fold?.prefix).toHaveLength(2)

    const summary = summarizeProcessFold(fold!.prefix, false)
    expect(summary.toolCount).toBe(2)
    expect(summary.failedCount).toBe(0)
    expect(summary.diff).toEqual({ added: 2, removed: 1 })
  })

  it('folds thinking plus multi-call batch while leaving a single 1-tool step unwrapped', () => {
    const singleGroup: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' }), makeTool({ callId: 'c2' })] },
      { kind: 'text', text: 'Done.' }
    ]
    expect(getTurnProcessFold(singleGroup, false, false)).toBeNull()

    const thinkingAndParallelCalls: TurnBlock[] = [
      { kind: 'thinking', text: 'Inspect files first.' },
      { kind: 'tools', events: [makeTool({ callId: 'c1' }), makeTool({ callId: 'c2' })] },
      { kind: 'text', text: 'Checked both files.' }
    ]
    const fold = getTurnProcessFold(thinkingAndParallelCalls, false, false)
    expect(fold).not.toBeNull()
    expect(summarizeProcessFold(fold!.prefix, true).label).toBe('已完成 · 2 项操作 · 1 轮思考')
  })

  it('does not fold while pending, errored at turn level, or on simple 1-step turns', () => {
    const multi: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2' })] },
      { kind: 'text', text: 'Final answer' }
    ]
    expect(getTurnProcessFold(multi, true, false)).toBeNull()
    expect(getTurnProcessFold(multi, false, true)).toBeNull()

    const singleStep: TurnBlock[] = [
      { kind: 'thinking', text: 'Think once.' },
      { kind: 'tools', events: [makeTool()] },
      { kind: 'text', text: 'Done.' }
    ]
    expect(getTurnProcessFold(singleStep, false, false)).toBeNull()
  })

  it('folds settled turns that recovered from intermediate tool errors or rejections with failure count', () => {
    const withError: TurnBlock[] = [
      { kind: 'thinking', text: 'Initial probe.' },
      { kind: 'tools', events: [makeTool({ callId: 'c1', state: 'error', result: 'timeout' })] },
      { kind: 'thinking', text: 'Retry with narrower scope.' },
      { kind: 'tools', events: [makeTool({ callId: 'c2' }), makeTool({ callId: 'c3' })] },
      { kind: 'text', text: 'Cleanup finished.' }
    ]
    const errFold = getTurnProcessFold(withError, false, false)
    expect(errFold).not.toBeNull()
    expect(errFold?.prefix).toHaveLength(4)
    expect(summarizeProcessFold(errFold!.prefix, true)).toMatchObject({
      toolCount: 3,
      thinkingCount: 2,
      failedCount: 1,
      label: '已完成 · 3 项操作 · 2 轮思考 · 1 失败'
    })
    expect(summarizeProcessFold(errFold!.prefix, false).label).toBe('Done · 3 actions · 2 thoughts · 1 failed')

    const withRejected: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2', state: 'rejected' })] },
      { kind: 'text', text: 'Skipped unsafe step.' }
    ]
    const rejFold = getTurnProcessFold(withRejected, false, false)
    expect(rejFold).not.toBeNull()
    expect(summarizeProcessFold(rejFold!.prefix, false).failedCount).toBe(1)
  })

  it('does not fold turns with live/blocked states, injected notes, or no visible final text', () => {
    const withRunning: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2', state: 'running' })] },
      { kind: 'text', text: 'Still running.' }
    ]
    expect(getTurnProcessFold(withRunning, false, false)).toBeNull()

    const withAwaitingInput: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2', toolName: 'ask_user', state: 'awaiting-input' })] },
      { kind: 'text', text: 'Waiting for answer.' }
    ]
    expect(getTurnProcessFold(withAwaitingInput, false, false)).toBeNull()

    const withQueued: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2', state: 'queued' })] },
      { kind: 'text', text: 'Queued.' }
    ]
    expect(getTurnProcessFold(withQueued, false, false)).toBeNull()

    const withInjected: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'injected', text: 'stop and check foo' },
      { kind: 'tools', events: [makeTool({ callId: 'c2' })] },
      { kind: 'text', text: 'Checked foo.' }
    ]
    expect(getTurnProcessFold(withInjected, false, false)).toBeNull()

    const toolsOnly: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2' })] }
    ]
    expect(getTurnProcessFold(toolsOnly, false, false)).toBeNull()

    const strippedTail: TurnBlock[] = [
      { kind: 'tools', events: [makeTool({ callId: 'c1' })] },
      { kind: 'tools', events: [makeTool({ callId: 'c2' })] },
      { kind: 'text', text: '[forged recap only]' }
    ]
    expect(
      getTurnProcessFold(strippedTail, false, false, (s) => (s === '[forged recap only]' ? '' : s))
    ).toBeNull()
  })
})

describe('aggregateEventDiffStats', () => {
  it('sums diff lines across edits and ignores error/reverted/unchanged calls', () => {
    const events: AgentToolEvent[] = [
      makeTool({ toolName: 'edit_file', state: 'done', oldText: 'one\ntwo', newText: 'one\ntwo\nthree' }),
      makeTool({ toolName: 'edit_file', state: 'reverted', oldText: 'a', newText: 'b\nc' }),
      makeTool({ toolName: 'edit_file', state: 'error', oldText: 'x', newText: 'y' }),
      makeTool({ toolName: 'read_file', state: 'done' })
    ]
    expect(aggregateEventDiffStats(events)).toEqual({ added: 1, removed: 0 })
    expect(aggregateEventDiffStats([makeTool({ toolName: 'read_file' })])).toBeNull()
  })
})

describe('default-collapsed tool auto-open helpers', () => {
  it('keeps tool groups open so compact entries remain visible while keeping row outputs collapsed', () => {
    const nonInteractiveStates: AgentToolEvent['state'][] = [
      'streaming',
      'queued',
      'running',
      'done',
      'error',
      'rejected'
    ]
    for (const state of nonInteractiveStates) {
      const ev = makeTool({ state })
      expect(shouldAutoOpenToolGroup([ev], true)).toBe(true)
      expect(shouldAutoOpenToolGroup([ev], false)).toBe(true)
      expect(hasInteractiveToolPrompt([ev], true)).toBe(false)
      expect(hasInteractiveToolPrompt([ev], false)).toBe(false)
      expect(shouldAutoExpandToolRowDetail(ev, true)).toBe(false)
      expect(shouldAutoExpandToolRowDetail(ev, false)).toBe(false)
    }
  })

  it('flags interactive prompts and auto-expands row details only on live pending approval', () => {
    const approval = makeTool({ state: 'pending-approval' })
    expect(shouldAutoOpenToolGroup([approval], true)).toBe(true)
    expect(hasInteractiveToolPrompt([approval], true)).toBe(true)
    expect(hasInteractiveToolPrompt([approval], false)).toBe(false)
    expect(shouldAutoExpandToolRowDetail(approval, true)).toBe(true)
    expect(shouldAutoExpandToolRowDetail(approval, false)).toBe(false)

    const question = makeTool({ toolName: 'ask_user', state: 'awaiting-input' })
    expect(shouldAutoOpenToolGroup([question], true)).toBe(true)
    expect(hasInteractiveToolPrompt([question], true)).toBe(true)
    expect(hasInteractiveToolPrompt([question], false)).toBe(false)
    // AskUserCard renders live outside the collapsible detail pane.
    expect(shouldAutoExpandToolRowDetail(question, true)).toBe(false)
    expect(shouldAutoExpandToolRowDetail(question, false)).toBe(false)
  })
})
