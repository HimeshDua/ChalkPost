import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'
import { configured, selectedModels, teacherKeys } from '../_shared/teacher-keys.ts'
import { answerRequest, answerSchema, answerInstruction, readAnswers, boundedJson, generationSchema, instruction, outputSchema, parseQuestions, providers, providerText, PublicError, relevantExcerpts } from './core.ts'
import { getCatalog } from '../_shared/model-catalog.ts'
import { planRequest } from './budget.ts'
import { generationFailure, RequestSizeError } from './provider-errors.ts'
import type { Generation } from './core.ts'
import { providerConfig as config, providerModel } from '../_shared/provider-config.ts'

const headers = { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' }
const auth = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
const fail = (error: string, status: number) => Response.json({ error }, { status, headers })

async function requestJson(input: Pick<Generation, 'provider'>, apiKey: string, model: string, plan: Pick<ReturnType<typeof planRequest>, 'user' | 'maxTokens'>, system = instruction, schema: object = outputSchema): Promise<unknown> {
  const { user, maxTokens } = plan
  const gemini = input.provider === 'gemini'
  const responses = input.provider === 'grok' || input.provider === 'openai'
  const endpoint = {
    gemini: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    grok: 'https://api.x.ai/v1/responses',
    openai: 'https://api.openai.com/v1/responses',
  }[input.provider]
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }]
  const body = gemini ? {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: maxTokens },
  } : responses ? {
    model, input: messages, store: false, max_output_tokens: maxTokens,
    text: { format: { type: 'json_schema', name: 'test_content', strict: true, schema: schema } },
  } : {
    model, messages,
    response_format: /^openai\/gpt-oss-(20|120)b$/.test(model)
      ? { type: 'json_schema', json_schema: { name: 'test_content', strict: true, schema: schema } }
      : { type: 'json_object' },
    max_completion_tokens: maxTokens,
  }
  const signal = AbortSignal.timeout(45_000)
  let raw: unknown
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', ...(gemini ? { 'x-goog-api-key': apiKey } : { Authorization: `Bearer ${apiKey}` }) },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw await generationFailure(response, model)
    try {
      raw = await boundedJson(response, 256_000)
    } catch {
      throw new PublicError('The provider returned an unreadable response. Try fewer questions.', 502)
    }
  } catch (error) {
    if (signal.aborted) throw new PublicError('AI took too long to respond. Try fewer questions or another provider.', 504)
    if (error instanceof PublicError) throw error
    throw new PublicError('Could not reach the AI provider. Try again shortly.', 502)
  }
  const text = providerText(raw, input.provider)
  try { return JSON.parse(text || '') }
  catch { throw new PublicError('The provider returned incomplete content. Retry this batch.', 502) }
}

async function generate(input: Generation, apiKey: string, model: string, plan: ReturnType<typeof planRequest>) {
  const raw = await requestJson(input, apiKey, model, plan)
  try { return parseQuestions(raw, input) }
  catch (error) {
    if (error instanceof PublicError) throw error
    throw new PublicError('AI returned invalid questions. Try another topic or provider.', 502)
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return fail('Use POST to generate questions.', 405)
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) return fail('Sign in to use AI.', 401)
  let body: unknown
  try { body = await boundedJson(request, 65_536) }
  catch (error) { return fail('Send valid question settings within the size limit.', error instanceof PublicError ? error.status : 400) }
  const status = !!body && typeof body === 'object' && 'action' in body && body.action === 'status' && Object.keys(body).length === 1
  const answers = answerRequest.safeParse(body)
  const parsed = generationSchema.safeParse(body)
  if (!status && !answers.success && !parsed.success) return fail('Choose a provider, subject, topic and 1–10 questions. Check the source selection.', 400)
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const keySet = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}')
    const key = keySet.default || Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')
    if (!url || !key) return fail('AI generation is not configured yet.', 503)
    const caller = createClient(url, key, { auth, global: { headers: { Authorization: `Bearer ${token}` } } })
    const { data: { user }, error: authError } = await caller.auth.getUser(token)
    if (isAuthRetryableFetchError(authError) || authError?.status === 429) return fail('Sign-in verification is unavailable. Try again shortly.', 503)
    if (authError || !user || user.is_anonymous) return fail('Your session expired. Sign in again.', 401)
    const { data: memberships, error: roleError } = await caller.from('memberships').select('role').eq('user_id', user.id).eq('role', 'teacher').limit(1)
    if (roleError) return fail('Teacher access could not be checked. Try again shortly.', 503)
    if (!memberships?.some(row => row.role === 'teacher')) return fail('Only teachers can generate questions.', 403)
    if (status) {
      const [saved, preferences] = await Promise.all([configured(user.id), selectedModels(user.id)])
      const available = providers.filter(provider => saved.includes(provider) || !!Deno.env.get(config[provider].key))
      const selected = Object.fromEntries(available.map(provider => [
        provider, preferences[provider] || Deno.env.get(config[provider].model) || config[provider].defaultModel,
      ]))
      return Response.json({ providers: available, selected }, { headers })
    }
    const input = answers.data ?? parsed.data
    if (!input) return fail('Invalid question settings.', 400)
    const [personal, selected] = await Promise.all([teacherKeys(user.id, input.provider), selectedModels(user.id)])
    const apiKey = personal[input.provider] || Deno.env.get(config[input.provider].key)
    if (!apiKey) return fail('Add an API key for this provider in AI settings first.', 422)
    const model = providerModel(input.provider, name => selected[input.provider] || Deno.env.get(name))
    if ('action' in input) {
      const quota = await caller.rpc('consume_ai_quota')
      if (quota.error) return fail('Could not check AI usage.', 503)
      if (quota.data !== true) return fail('AI request limit reached. Try again later.', 429)
      const raw = await requestJson(input, apiKey, model, {
        user: JSON.stringify({ questions: input.questions, priorAnswers: input.priorAnswers }), maxTokens: 2048,
      }, answerInstruction, answerSchema)
      return Response.json({ answers: readAnswers(raw, input.questions.length) }, { headers })
    }
    const { data: subject, error: subjectError } = await caller.from('subjects').select('id').eq('id', input.subjectId).eq('owner_id', user.id).maybeSingle()
    if (subjectError) return fail('The subject library could not be loaded. Try again.', 503)
    if (!subject) return fail('This subject is unavailable.', 404)
    let query = caller.from('subject_sources').select('id,title,content').eq('subject_id', input.subjectId).order('created_at', { ascending: true }).limit(101)
    if (input.sourceIds.length) query = query.in('id', [...new Set(input.sourceIds)])
    const { data: sources, error: sourceError } = await query
    if (sourceError) return fail('The subject material could not be loaded. Try again.', 503)
    if (input.sourceIds.some(id => !sources?.some(source => source.id === id))) return fail('Some selected sources are no longer available. Select them again.', 404)
    if ((sources?.length ?? 0) > 100) return fail('Select up to 100 sources for this request.', 400)
    const excerpts = relevantExcerpts(sources ?? [], [input.topic, input.guidance].filter(Boolean).join(' '))
    if (!excerpts.length) return fail('Add readable text or a text-based PDF to this subject first.', 422)
    const { data: allowed, error: quotaError } = await caller.rpc('consume_ai_quota')
    if (quotaError) return fail('AI usage could not be checked. Try again shortly.', 503)
    if (allowed !== true) return fail('You reached the AI request limit. Wait a minute, or try tomorrow if your daily limit is reached.', 429)
    const catalog = await getCatalog(input.provider, apiKey)
    const limits = catalog.find(item => item.id === model)
    if (!limits) return fail(model + ' is no longer listed for this key. Choose another model in AI settings.', 422)
    const plan = planRequest(input, excerpts, limits)
    let questions: string[]
    try {
      questions = await generate(input, apiKey, model, plan)
    } catch (error) {
      if (input.provider !== 'groq' || !(error instanceof RequestSizeError)) throw error
      // Account request limits can be lower than the advertised model context.
      // Retry once, keeping the highest-ranked passages and the requested count.
      const compact = planRequest(input, excerpts, {
        context: Math.min(limits.context, 8192),
        output: Math.min(limits.output, 2048),
      })
      if (compact.user === plan.user && compact.maxTokens === plan.maxTokens) throw error
      questions = await generate(input, apiKey, model, compact)
    }
    return Response.json({ questions }, { headers })
  } catch (error) {
    return error instanceof PublicError ? fail(error.message, error.status) : fail('AI generation is temporarily unavailable. Try again shortly.', 503)
  }
})
