import type { Provider } from './provider-config.ts'

export function keyMatchesProvider(provider: Provider, key: string): boolean {
  const recognized = key.startsWith('AIza') ? 'gemini' : key.startsWith('gsk_') ? 'groq' : key.startsWith('xai-') ? 'grok' : key.startsWith('sk-') ? 'openai' : null
  return recognized === null || recognized === provider
}
