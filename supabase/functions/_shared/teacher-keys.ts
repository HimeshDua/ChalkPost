import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { seal, unseal } from './key-crypto.ts'
export { providers } from './provider-config.ts'
import type { Provider } from './provider-config.ts'
function admin() {
  const secret =
    JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return createClient(Deno.env.get('SUPABASE_URL')!, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
async function records(owner: string) {
  const { data, error } = await admin().rpc('teacher_key_records', { p_owner: owner })
  if (error) throw Error('Provider storage unavailable')
  return data as { provider: Provider; ciphertext: string }[]
}
export async function configured(owner: string) {
  return (await records(owner)).map((r) => r.provider)
}
export async function teacherKeys(owner: string, selected: Provider) {
  const result: Partial<Record<Provider, string>> = {}
  for (const row of await records(owner)) {
    if (row.provider !== selected) continue
    result[row.provider] = await unseal(
      Deno.env.get('CHALKPOST_KEY_SECRET')!,
      owner,
      row.provider,
      row.ciphertext,
    )
  }
  return result
}
export async function selectedModels(owner: string): Promise<Partial<Record<Provider, string>>> {
  const { data, error } = await admin().rpc('teacher_model_records', { p_owner: owner })
  if (error) throw Error('Provider model settings unavailable')
  return Object.fromEntries((data as { provider: Provider; model: string }[]).map(row => [row.provider, row.model]))
}
export async function writeKey(owner: string, provider: Provider, value: string | null | undefined, model?: string) {
  const ciphertext =
    value == null
      ? null
      : await seal(Deno.env.get('CHALKPOST_KEY_SECRET')!, owner, provider, value)
  const { error } = await admin().rpc('write_teacher_provider', {
    p_owner: owner,
    p_provider: provider,
    p_ciphertext: ciphertext,
    p_model: model ?? null,
    p_keep_key: value === undefined,
    p_remove: value === null,
  })
  if (error) throw Error('Provider settings unavailable')
}
