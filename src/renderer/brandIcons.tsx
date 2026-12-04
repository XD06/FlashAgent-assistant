import React from 'react'
import claudeColorSvg from '@lobehub/icons-static-svg/icons/claude-color.svg'
import cohereColorSvg from '@lobehub/icons-static-svg/icons/cohere-color.svg'
import deeplColorSvg from '@lobehub/icons-static-svg/icons/deepl-color.svg'
import deepseekColorSvg from '@lobehub/icons-static-svg/icons/deepseek-color.svg'
import doubaoColorSvg from '@lobehub/icons-static-svg/icons/doubao-color.svg'
import geminiColorSvg from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import grokSvg from '@lobehub/icons-static-svg/icons/grok.svg'
import groqSvg from '@lobehub/icons-static-svg/icons/groq.svg'
import hunyuanColorSvg from '@lobehub/icons-static-svg/icons/hunyuan-color.svg'
import kimiSvg from '@lobehub/icons-static-svg/icons/kimi.svg'
import metaColorSvg from '@lobehub/icons-static-svg/icons/meta-color.svg'
import microsoftColorSvg from '@lobehub/icons-static-svg/icons/microsoft-color.svg'
import minimaxColorSvg from '@lobehub/icons-static-svg/icons/minimax-color.svg'
import mistralColorSvg from '@lobehub/icons-static-svg/icons/mistral-color.svg'
import nvidiaColorSvg from '@lobehub/icons-static-svg/icons/nvidia-color.svg'
import ollamaSvg from '@lobehub/icons-static-svg/icons/ollama.svg'
import openaiSvg from '@lobehub/icons-static-svg/icons/openai.svg'
import openrouterSvg from '@lobehub/icons-static-svg/icons/openrouter.svg'
import perplexityColorSvg from '@lobehub/icons-static-svg/icons/perplexity-color.svg'
import qwenColorSvg from '@lobehub/icons-static-svg/icons/qwen-color.svg'
import siliconcloudColorSvg from '@lobehub/icons-static-svg/icons/siliconcloud-color.svg'
import stepfunColorSvg from '@lobehub/icons-static-svg/icons/stepfun-color.svg'
import tencentColorSvg from '@lobehub/icons-static-svg/icons/tencent-color.svg'
import xiaomimimoSvg from '@lobehub/icons-static-svg/icons/xiaomimimo.svg'
import yandexSvg from '@lobehub/icons-static-svg/icons/yandex.svg'
import yiSvg from '@lobehub/icons-static-svg/icons/yi.svg'
import zhipuColorSvg from '@lobehub/icons-static-svg/icons/zhipu-color.svg'
import { resolveModelBrand, type ModelBrandHints, type ModelBrandKey } from '@shared/modelBrand'
import type { TranslateServiceId } from '@shared/types'
import { Icon } from './icons'

type BrandVisual =
  | { kind: 'color'; src: string; className?: string }
  | { kind: 'mask'; src: string; color: string }

const MODEL_BRAND_VISUALS: Partial<Record<ModelBrandKey, BrandVisual>> = {
  openai: { kind: 'mask', src: openaiSvg, color: '#10A37F' },
  claude: { kind: 'color', src: claudeColorSvg },
  gemini: { kind: 'color', src: geminiColorSvg },
  deepseek: { kind: 'color', src: deepseekColorSvg },
  qwen: { kind: 'color', src: qwenColorSvg },
  zhipu: { kind: 'color', src: zhipuColorSvg },
  kimi: { kind: 'mask', src: kimiSvg, color: '#1783FF' },
  grok: { kind: 'mask', src: grokSvg, color: 'currentColor' },
  meta: { kind: 'color', src: metaColorSvg },
  mistral: { kind: 'color', src: mistralColorSvg },
  minimax: { kind: 'color', src: minimaxColorSvg },
  doubao: { kind: 'color', src: doubaoColorSvg },
  hunyuan: { kind: 'color', src: hunyuanColorSvg },
  stepfun: { kind: 'color', src: stepfunColorSvg },
  yi: { kind: 'mask', src: yiSvg, color: '#00A854' },
  cohere: { kind: 'color', src: cohereColorSvg },
  perplexity: { kind: 'color', src: perplexityColorSvg },
  nvidia: { kind: 'color', src: nvidiaColorSvg },
  microsoft: { kind: 'color', src: microsoftColorSvg },
  xiaomi: { kind: 'mask', src: xiaomimimoSvg, color: '#FF6900' },
  siliconcloud: { kind: 'color', src: siliconcloudColorSvg },
  openrouter: { kind: 'mask', src: openrouterSvg, color: 'currentColor' },
  ollama: { kind: 'mask', src: ollamaSvg, color: 'currentColor' },
  groq: { kind: 'mask', src: groqSvg, color: '#F55036' }
}

const SERVICE_VISUALS: Partial<Record<TranslateServiceId, BrandVisual>> = {
  microsoft: { kind: 'color', src: microsoftColorSvg },
  tencent: { kind: 'color', src: tencentColorSvg },
  yandex: { kind: 'mask', src: yandexSvg, color: '#FC3F1D' },
  deeplx: { kind: 'color', src: deeplColorSvg, className: 'brand-icon--deepl' }
}

function MaskedSvgIcon({ src, color, size }: { src: string; color: string; size: number }) {
  const maskValue = `url("${src}")`
  return (
    <span
      className="brand-icon brand-icon--mask"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        WebkitMaskImage: maskValue,
        maskImage: maskValue
      }}
    />
  )
}

function renderVisual(visual: BrandVisual, size: number) {
  if (visual.kind === 'mask') {
    return <MaskedSvgIcon src={visual.src} color={visual.color} size={size} />
  }
  return (
    <img
      src={visual.src}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={visual.className ? `brand-icon ${visual.className}` : 'brand-icon'}
    />
  )
}

function DictBadgeSvg({ bg, label, size }: { bg: string; label: string; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="brand-icon">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill={bg} />
      <text
        x="12"
        y="16.3"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="12.5"
        fontWeight="700"
        fontFamily="system-ui, -apple-system, 'Microsoft YaHei', sans-serif">
        {label}
      </text>
    </svg>
  )
}

/** Render the inferred AI model/provider brand logo at the given square size. */
export function ModelBrandIcon({
  model,
  providerName,
  baseUrl,
  apiType,
  size = 16
}: ModelBrandHints & { model?: string; size?: number }) {
  const brand = resolveModelBrand(model, { providerName, baseUrl, apiType })
  const visual = MODEL_BRAND_VISUALS[brand]
  if (visual) return renderVisual(visual, size)
  return <Icon name="sparkles" size={size} />
}

/** Render the brand icon for any built-in translation or dictionary service. */
export function TranslateServiceIcon({
  serviceId,
  model,
  providerName,
  baseUrl,
  apiType,
  size = 16
}: ModelBrandHints & {
  serviceId: TranslateServiceId
  model?: string
  size?: number
}) {
  if (serviceId === 'ai') {
    return (
      <ModelBrandIcon
        model={model}
        providerName={providerName}
        baseUrl={baseUrl}
        apiType={apiType}
        size={size}
      />
    )
  }
  const visual = SERVICE_VISUALS[serviceId]
  if (visual) return renderVisual(visual, size)
  if (serviceId === 'youdaoDict') return <DictBadgeSvg bg="#E11D2E" label="有" size={size} />
  if (serviceId === 'icibaDict') return <DictBadgeSvg bg="#1677FF" label="词" size={size} />
  if (serviceId === 'iciba') return <DictBadgeSvg bg="#0EA5E9" label="译" size={size} />
  return <Icon name="languages" size={size} />
}
