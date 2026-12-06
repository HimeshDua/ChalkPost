import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Backend } from '../../data/backend'
import { z } from 'zod'
export const names = { gemini: 'Google Gemini', groq: 'Groq', grok: 'Grok by xAI', openai: 'OpenAI' }
export const provider = z.enum(['gemini', 'groq', 'grok', 'openai'])
export type Provider = z.infer<typeof provider>
export const settings = z.object({
  personal: z.array(provider),
  shared: z.array(provider),
  selected: z.partialRecord(provider, z.string()).default({}),
})
export async function invoke<T>(
  client: Backend,
  fn: string,
  body: Record<string, unknown>,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
) {
  const { data, error } = await client.functions.invoke(fn, {
    body,
    signal,
    timeout: 60000,
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    throw Error(
      detail?.error ||
        (error.context.status === 401
          ? 'Sign in again.'
          : 'The service is unavailable. Try again.'),
    )
  }
  if (error)
    throw Error('Could not reach the service. Check your connection and try again.')
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw Error('Unexpected response. Please retry.')
  return parsed.data
}

const generationStatus = z.object({
  providers: z.array(provider),
  selected: z.partialRecord(provider, z.string()).default({}),
})

export function readGenerationStatus(client: Backend, signal: AbortSignal) {
  return invoke(client, 'generate-questions', { action: 'status' }, generationStatus, signal)
}
