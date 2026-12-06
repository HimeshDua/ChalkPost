import { PublicError } from './bounded-json.ts'

export const providers = ['gemini', 'groq', 'grok', 'openai'] as const
export type Provider = (typeof providers)[number]
export const providerConfig = {
  gemini: { key: 'GEMINI_API_KEY', model: 'GEMINI_MODEL', defaultModel: 'gemini-3.5-flash-lite' },
  groq: { key: 'GROQ_API_KEY', model: 'GROQ_MODEL', defaultModel: 'openai/gpt-oss-20b' },
  grok: { key: 'XAI_API_KEY', model: 'XAI_MODEL', defaultModel: 'grok-4.7' },
  openai: { key: 'OPENAI_API_KEY', model: 'OPENAI_MODEL', defaultModel: 'gpt-6-luna' },
} as const

export function isModelId(provider: Provider, value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100 &&
    /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(value) &&
    !value.split('/').some(part => part === '.' || part === '..') &&
    (provider !== 'gemini' || !value.includes('/'))
}

export function providerModel(provider: Provider, env: (name: string) => string | undefined): string {
  const settings = providerConfig[provider]
  const model = env(settings.model) || settings.defaultModel
  if (!isModelId(provider, model))
    throw new PublicError('The configured AI model is invalid. Update the server settings.', 503)
  return model
}
