import { describe, expect, it } from 'vitest'
import { resolveAskUserOptionMeta } from './askUserMeta'

describe('resolveAskUserOptionMeta', () => {
  it('detects explicit recommended flag and cleans redundant tag in displayLabel', () => {
    expect(resolveAskUserOptionMeta({ label: '本地保留', recommended: true })).toEqual({
      displayLabel: '本地保留',
      isRecommended: true
    })
    expect(resolveAskUserOptionMeta({ label: '本地保留（推荐）', recommended: true })).toEqual({
      displayLabel: '本地保留',
      isRecommended: true
    })
  })

  it('detects recommendation tags in option label and strips them for display', () => {
    expect(resolveAskUserOptionMeta({ label: 'Vite + React (推荐)' })).toEqual({
      displayLabel: 'Vite + React',
      isRecommended: true
    })
    expect(resolveAskUserOptionMeta({ label: '默认方案（AI推荐）' })).toEqual({
      displayLabel: '默认方案',
      isRecommended: true
    })
    expect(resolveAskUserOptionMeta({ label: '[Recommended] TypeScript' })).toEqual({
      displayLabel: 'TypeScript',
      isRecommended: true
    })
    // Preserves label if stripping would leave an empty string
    expect(resolveAskUserOptionMeta({ label: '(推荐)' })).toEqual({
      displayLabel: '(推荐)',
      isRecommended: true
    })
  })

  it('detects recommendation cues in description when affirmative', () => {
    expect(
      resolveAskUserOptionMeta({
        label: '三份文档都不入库',
        description: '按仓内惯例保留在本地。推荐。'
      })
    ).toEqual({
      displayLabel: '三份文档都不入库',
      isRecommended: true
    })

    expect(
      resolveAskUserOptionMeta({
        label: 'Standard setup',
        description: 'Recommended for most projects.'
      })
    ).toEqual({
      displayLabel: 'Standard setup',
      isRecommended: true
    })
  })

  it('does not misclassify negated recommendations in description', () => {
    expect(
      resolveAskUserOptionMeta({
        label: '关闭校验',
        description: '生产环境不推荐此选项。'
      })
    ).toEqual({
      displayLabel: '关闭校验',
      isRecommended: false
    })

    expect(
      resolveAskUserOptionMeta({
        label: 'Legacy mode',
        description: 'Not recommended for new workspaces.'
      })
    ).toEqual({
      displayLabel: 'Legacy mode',
      isRecommended: false
    })
  })

  it('returns plain metadata for normal options', () => {
    expect(
      resolveAskUserOptionMeta({
        label: '三份全部入库',
        description: '三份文档一并提交入库。'
      })
    ).toEqual({
      displayLabel: '三份全部入库',
      isRecommended: false
    })
  })
})
