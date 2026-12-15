import type { AskUserOption } from '@shared/types'

export interface AskUserOptionMeta {
  displayLabel: string
  isRecommended: boolean
}

const LABEL_TRAILING_REC_RE = /\s*[（(\[【]\s*(?:AI\s*)?(?:推荐|建议|首选|recommended)\s*[）)\]】]\s*$/i
const LABEL_LEADING_REC_RE = /^\s*[（(\[【]\s*(?:AI\s*)?(?:推荐|建议|首选|recommended)\s*[）)\]】]\s*/i

const DESC_NEGATION_RE = /(?:不|非|勿|别|未)\s*(?:推荐|建议)|暂不推荐|\bnot\s+recommended\b|\bunrecommended\b/i
const DESC_POSITIVE_RE = /(?:^|[^\u4e00-\u9fa5])(?:(?:强烈|最|默认|优先|AI\s*)?推荐)|\brecommended\b/i

function stripLabelRecTag(label: string): { cleaned: string; matched: boolean } {
  let cleaned = label
  let matched = false
  if (LABEL_TRAILING_REC_RE.test(cleaned)) {
    cleaned = cleaned.replace(LABEL_TRAILING_REC_RE, '').trim()
    matched = true
  }
  if (LABEL_LEADING_REC_RE.test(cleaned)) {
    cleaned = cleaned.replace(LABEL_LEADING_REC_RE, '').trim()
    matched = true
  }
  return { cleaned: cleaned || label, matched }
}

/**
 * Derive presentation metadata for an `ask_user` option while keeping `opt.label`
 * intact for answer submission. Supports both explicit `recommended: true` and
 * legacy label/description recommendation cues.
 */
export function resolveAskUserOptionMeta(opt: AskUserOption): AskUserOptionMeta {
  const { cleaned, matched: labelMatched } = stripLabelRecTag(opt.label)
  if (opt.recommended === true) {
    return { displayLabel: cleaned, isRecommended: true }
  }
  if (labelMatched) {
    return { displayLabel: cleaned, isRecommended: true }
  }
  const desc = opt.description?.trim()
  if (desc && !DESC_NEGATION_RE.test(desc) && DESC_POSITIVE_RE.test(desc)) {
    return { displayLabel: opt.label, isRecommended: true }
  }
  return { displayLabel: opt.label, isRecommended: false }
}
