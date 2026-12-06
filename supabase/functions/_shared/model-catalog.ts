import { boundedJson, PublicError } from './bounded-json.ts'
import { keyMatchesProvider } from './provider-key-format.ts'
import { isModelId } from './provider-config.ts'
import type { Provider } from './provider-config.ts'

export type ModelInfo = {
  id: string
  context: number
  output: number
  recommended: boolean
  estimated: boolean
}

const catalogEndpoints = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
  groq: 'https://api.groq.com/openai/v1/models',
  grok: 'https://api.x.ai/v1/language-models',
  openai: 'https://api.openai.com/v1/models',
} as const

// OpenAI's models endpoint lists access, not capabilities or token ceilings.
// Keep the picker to documented Responses + structured text families. A dated
// snapshot inherits its family's conservative budget. Specialized models stay out.
function openaiFamily(id: string) {
  const family = id.replace(/-\d{4}-\d{2}-\d{2}$/, '')
  if (family === 'gpt-4o' && /-2024-05-13$/.test(id)) return undefined
  return /^(?:gpt-4o(?:-mini)?|gpt-4\.1(?:-mini|-nano)?|gpt-5(?:\.\d+)?(?:-mini|-nano)?|gpt-6(?:\.\d+)?-(?:luna|terra|sol|astra)|o3(?:-mini)?|o4-mini)$/.test(family)
    ? family : undefined
}

function textModel(provider: Provider, row: Record<string, unknown>): string[] {
  if (row.active === false) return []
  if (provider === 'gemini') {
    const id = typeof row.name === 'string' && row.name.startsWith('models/') ? row.name.slice(7) : undefined
    if (!isModelId(provider, id) || !Array.isArray(row.supportedGenerationMethods) ||
        !row.supportedGenerationMethods.includes('generateContent') ||
        /(?:image|imagen|veo|tts|audio|music|robotics)/i.test(id)) return []
    return [id]
  }
  if (!isModelId(provider, row.id) || (row.object !== undefined && row.object !== 'model')) return []
  if (provider === 'openai') return openaiFamily(row.id) ? [row.id] : []
  if (provider === 'grok') {
    const hasText = (value: unknown) => Array.isArray(value) && value.some(modality =>
      typeof modality === 'string' && modality.toLowerCase() === 'text')
    if (!hasText(row.input_modalities) || !hasText(row.output_modalities)) return []
    return [row.id, ...(Array.isArray(row.aliases) ? row.aliases.filter(alias => isModelId(provider, alias)) : [])]
  }
  // Groq's catalog does not expose modalities. Exclude its dedicated audio,
  // embedding and moderation families, which cannot write test questions.
  if (/(?:whisper|tts|playai|orpheus|guard|embedding|speech|audio|moderation)/i.test(row.id)) return []
  return [row.id]
}

function tokenLimit(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000
    ? value : undefined
}

function modelInfo(provider: Provider, id: string, row: Record<string, unknown>): ModelInfo {
  if (provider === 'openai') {
    const family = openaiFamily(id) ?? ''
    // Values are intentionally below published family limits. Since /models
    // does not report them, show them as estimates and recheck access per batch.
    const knownGpt5 = /^gpt-5(?:\.1|\.2|\.4)?(?:-mini|-nano)?$/.test(family)
    const knownGpt6 = /^gpt-6(?:\.1|\.2)?-(?:luna|terra|sol|astra)$/.test(family)
    const context = family.startsWith('gpt-4o') ? 128_000
      : family.startsWith('gpt-4.1') ? 1_000_000
      : knownGpt5 ? 400_000
      : knownGpt6 ? 1_000_000
      : /^o[34]/.test(family) ? 200_000 : 4096
    const output = family.startsWith('gpt-4o') ? 16_384
      : family.startsWith('gpt-4.1') ? 32_768
      : knownGpt5 || knownGpt6 || /^o[34]/.test(family) ? 100_000 : 2048
    return { id, context, output, recommended: false, estimated: true }
  }
  const context = tokenLimit(provider === 'gemini' ? row.inputTokenLimit
    : provider === 'groq' ? row.context_window : row.context_length)
  const output = tokenLimit(provider === 'gemini' ? row.outputTokenLimit
    : row.max_completion_tokens ?? row.max_output_tokens)
  // Gemini publishes separate input/output ceilings. Treat input as a combined
  // ceiling too, which is conservative and cannot overrun its input allowance.
  const safeContext = context ?? 4096
  const safeOutput = Math.min(output ?? 2048, safeContext)
  const recommendedName = provider === 'gemini'
    ? /^gemini-.*flash/.test(id) && !/(?:preview|experimental|exp-|thinking)/i.test(id)
    : provider === 'groq'
      ? /^(?:openai\/gpt-oss-20b|llama-3\.[13]-(?:8b-instant|70b-versatile))$/.test(id)
      : /^grok-.*fast/.test(id) && !/reasoning/.test(id.replace('non-reasoning', ''))
  return { id, context: safeContext, output: safeOutput,
    recommended: recommendedName && (context === undefined || context >= 16_384) && safeOutput >= 2048,
    estimated: !context || !output }
}

async function requestCatalog(endpoint: string, key: string, provider: Provider, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(endpoint, {
    method: 'GET', redirect: 'error', signal,
    headers: provider === 'gemini' ? { 'x-goog-api-key': key } : { Authorization: 'Bearer ' + key },
  })
  if (!response.ok) {
    await response.body?.cancel()
    if ([400, 401, 403].includes(response.status)) throw new PublicError('The provider rejected this key. Check the key and its permissions.', 422)
    if (response.status === 429) throw new PublicError('The provider is limiting requests. Wait a moment and try again.', 429)
    throw new PublicError('The provider could not load models. Try again shortly.', 502)
  }
  const raw = await boundedJson(response, 262_144)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid catalog')
  return raw as Record<string, unknown>
}

export async function getCatalog(provider: Provider, key: string): Promise<ModelInfo[]> {
  if (!/^[!-~]{12,1024}$/.test(key)) throw new PublicError('Enter a valid API key without spaces.', 400)
  if (!keyMatchesProvider(provider, key)) throw new PublicError('This key belongs to a different provider. Choose its provider and try again.', 422)
  const signal = AbortSignal.timeout(10_000)
  const models = new Map<string, ModelInfo>()
  const canonical = new Map<string, string>()
  const metadata = new Map<string, Record<string, unknown>>()
  const tokens = new Set<string>()
  let nextToken: string | undefined
  try {
    for (let page = 0; page < 10; page++) {
      const endpoint = new URL(catalogEndpoints[provider])
      if (provider === 'gemini') {
        endpoint.searchParams.set('pageSize', '100')
        if (nextToken) endpoint.searchParams.set('pageToken', nextToken)
      }
      const data = await requestCatalog(endpoint.toString(), key, provider, signal)
      const rows = provider === 'groq' || provider === 'openai' ? data.data : data.models
      if (!Array.isArray(rows) || rows.length > 1000) throw Error('Invalid catalog')
      for (const row of rows) {
        if (row && typeof row === 'object' && !Array.isArray(row)) {
          for (const id of textModel(provider, row as Record<string, unknown>)) {
            models.set(id, modelInfo(provider, id, row as Record<string, unknown>))
            metadata.set(id, row as Record<string, unknown>)
            canonical.set(id, typeof (row as Record<string, unknown>).id === 'string' ? (row as Record<string, unknown>).id as string : id)
          }
        }
      }
      if (models.size > 1000) throw Error('Catalog too large')
      if (provider !== 'gemini' || data.nextPageToken === undefined || data.nextPageToken === '') {
        if (!models.size) throw new PublicError('This key has no available models that can generate text questions. Check model access with the provider.', 422)
        if (provider === 'grok') {
          // Limits are optional metadata. A valid language catalog remains usable
          // when this endpoint is unavailable or this key cannot query it.
          let limits: Record<string, unknown> | undefined
          try {
            limits = await requestCatalog('https://api.x.ai/v1/models', key, provider, signal)
          } catch { /* Use conservative budgets from the language catalog. */ }
          if (Array.isArray(limits?.data) && limits.data.length <= 1000) {
            for (const row of limits.data) {
              if (!row || typeof row !== 'object' || Array.isArray(row)) continue
              const item = row as Record<string, unknown>
              if (!tokenLimit(item.context_length)) continue
              const ids = [item.id, ...(Array.isArray(item.aliases) ? item.aliases : [])]
              for (const alias of models.keys()) {
                if (ids.includes(alias) || ids.includes(canonical.get(alias))) {
                  models.set(alias, modelInfo(provider, alias, { ...metadata.get(alias), ...item, id: alias }))
                }
              }
            }
          }
        }
        const result = [...models.values()].sort((a, b) => a.id.localeCompare(b.id))
        if (provider === 'openai') {
          const preferred = ['gpt-6-luna', 'gpt-4.1-mini', 'gpt-4o-mini', 'gpt-5-mini']
          const recommended = preferred.map(id => models.get(id) ?? result.find(model => openaiFamily(model.id) === id)).find(Boolean)
          if (recommended) recommended.recommended = true
        }
        return result
      }
      if (typeof data.nextPageToken !== 'string' || data.nextPageToken.length > 4096 || tokens.has(data.nextPageToken)) throw Error('Invalid pagination')
      nextToken = data.nextPageToken
      tokens.add(nextToken)
    }
    throw Error('Catalog has too many pages')
  } catch (error) {
    if (signal.aborted) throw new PublicError('The provider took too long to load models. Try again.', 504)
    if (error instanceof PublicError && [422, 429, 502].includes(error.status)) throw error
    throw new PublicError('The provider could not load models. Try again shortly.', 502)
  }
}
