import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'
import { configured, selectedModels, teacherKeys, writeKey } from '../_shared/teacher-keys.ts'
import { providers, providerConfig } from '../_shared/provider-config.ts'
import { boundedJson, PublicError } from '../_shared/bounded-json.ts'
import { getCatalog, type ModelInfo } from '../_shared/model-catalog.ts'
const headers = {
  ...corsHeaders,
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const fail = (error: string, status: number) => Response.json({ error }, { status, headers })
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return fail('Use POST.', 405)
  const authorization = request.headers.get('Authorization') || ''
  if (!/^Bearer \S+$/i.test(authorization)) return fail('Sign in again.', 401)
  let parsedBody: unknown
  try {
    parsedBody = await boundedJson(request, 2048)
  } catch (error) {
    return fail('Send valid provider settings within the size limit.', error instanceof PublicError ? error.status : 400)
  }
  if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) return fail('Invalid request.', 400)
  const body = parsedBody as Record<string, unknown>
  try {
    const key =
      JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default ||
      Deno.env.get('SUPABASE_ANON_KEY')
    const client = createClient(Deno.env.get('SUPABASE_URL')!, key, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser(authorization.slice(7))
    if (isAuthRetryableFetchError(authError) || authError?.status === 429)
      return fail('Could not verify your session. Try again shortly.', 503)
    if (authError || !user || user.is_anonymous) return fail('Sign in again.', 401)
    const { data, error } = await client
      .from('memberships')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'teacher')
      .limit(1)
    if (error) throw error
    if (!data.length) return fail('Teacher access required.', 403)
    let verified: string | undefined
    let models: string[] | undefined
    let modelInfo: ModelInfo[] | undefined
    if (body.action !== 'status') {
      const provider = providers.find((p) => p === body.provider)
      const { action } = body
      if (!provider || !['save', 'remove', 'test', 'models'].some(value => value === action))
        return fail('Choose a provider and action.', 400)
      if (action === 'remove') {
        await writeKey(user.id, provider, null)
      } else {
        const candidate = action === 'test' ? undefined : body.key
        if (candidate !== undefined && (typeof candidate !== 'string' || !/^[!-~]{12,1024}$/.test(candidate)))
          return fail('Enter a valid API key without spaces.', 400)
        const apiKey = candidate ?? (await teacherKeys(user.id, provider))[provider] ??
          Deno.env.get(providerConfig[provider].key)
        if (!apiKey) return fail('Add an API key for this provider first.', 422)
        modelInfo = await getCatalog(provider, apiKey)
        models = modelInfo.map(model => model.id)
        if (!models.length) return fail('This key has no available text models. Check provider permissions.', 422)
        if (action === 'save') {
          // Older clients send only the key. Keep their existing model or configured default.
          const config = providerConfig[provider]
          const model = body.model === undefined
            ? (await selectedModels(user.id))[provider] || Deno.env.get(config.model) || config.defaultModel
            : body.model
          if (typeof model !== 'string' || !models.includes(model))
            return fail('That model is unavailable. Refresh the model list and choose another.', 422)
          await writeKey(user.id, provider, candidate, model)
        }
        if (action !== 'models') verified = provider
      }
    }
    const shared = providers.filter(p => Deno.env.get(providerConfig[p].key))
    const [personal, selected] = await Promise.all([configured(user.id), selectedModels(user.id)])
    return Response.json({ personal, shared, selected, verified, models, modelInfo }, { headers })
  } catch (error) {
    if (error instanceof PublicError) return fail(error.message, error.status)
    return error instanceof SyntaxError
      ? fail('Invalid request.', 400)
      : fail('Could not confirm provider settings. Refresh and try again.', 503)
  }
})
