import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

test('AI generation authorizes teachers, bounds requests and sanitizes provider failures', async t => {
  const teacher = '11111111-1111-1111-1111-111111111111'
  const subject = '22222222-2222-2222-2222-222222222222'
  const source = '33333333-3333-3333-3333-333333333333'
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_PUBLISHABLE_KEY: 'public-key', GROQ_API_KEY: 'server-private-key' }
  const payload = { provider: 'groq', subjectId: subject, sourceIds: [], topic: 'Electricity', kind: 'mcq', count: 1 }
  let handler, mode = 'ok', calls = [], selected = {}, personal = { gemini: 'personal-private-key', groq: 'personal-groq-key', grok: 'personal-xai-key' }
  const previousDeno = globalThis.Deno
  const previousKeys = globalThis.aiTeacherKeysFixture
  const previousModels = globalThis.aiTeacherModelsFixture
  globalThis.Deno = { env: { get: key => env[key] }, serve: fn => { handler = fn } }
  globalThis.aiTeacherKeysFixture = async user => {
    assert.equal(user, teacher)
    if (mode === 'keys-error') throw Error('private decrypt details')
    return personal
  }
  globalThis.aiTeacherModelsFixture = async user => { assert.equal(user, teacher); return selected }
  t.after(() => { globalThis.Deno = previousDeno; globalThis.aiTeacherKeysFixture = previousKeys; globalThis.aiTeacherModelsFixture = previousModels })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const body = request.body ? await request.json() : null
    calls.push({ url, request, body })
    if (url.host === 'database.test') {
      assert.equal(request.headers.get('authorization'), 'Bearer caller-token')
      assert.equal(request.headers.get('apikey'), 'public-key')
      if (url.pathname === '/auth/v1/user') return mode === 'invalid-session'
        ? Response.json({ error_code: 'bad_jwt' }, { status: 401 })
        : Response.json({ id: teacher, is_anonymous: mode === 'anonymous' })
      if (url.pathname === '/rest/v1/memberships') {
        assert.equal(url.searchParams.get('user_id'), 'eq.' + teacher)
        assert.equal(url.searchParams.get('role'), 'eq.teacher')
        if (mode === 'role-error') return Response.json({ message: 'secret-db-error' }, { status: 400 })
        return Response.json(mode === 'student' ? [] : [{ role: 'teacher' }])
      }
      if (url.pathname === '/rest/v1/subjects') {
        assert.equal(url.searchParams.get('id'), 'eq.' + subject)
        assert.equal(url.searchParams.get('owner_id'), 'eq.' + teacher)
        return Response.json(mode === 'foreign-subject' ? null : { id: subject })
      }
      if (url.pathname === '/rest/v1/subject_sources') {
        assert.equal(url.searchParams.get('subject_id'), 'eq.' + subject)
        assert.equal(url.searchParams.get('limit'), '101')
        if (url.searchParams.has('id')) assert.equal(url.searchParams.get('id'), `in.(${source})`)
        return Response.json(mode === 'empty' ? [] : [{ id: source, title: 'Physics notes', content: mode.startsWith('compact') || mode === 'waves' ? 'Notes. '.repeat(190) + 'Wave Motion transfers energy. '.repeat(800) : 'Electricity flows in a circuit. Current is measured in amperes.' }])
      }
      if (url.pathname === '/rest/v1/rpc/consume_ai_quota') {
        if (mode === 'quota-error') return Response.json({ message: 'private quota failure' }, { status: 400 })
        return Response.json(mode !== 'quota')
      }
      assert.fail('Unexpected database request')
    }
    assert.ok(calls.some(call => call.url.pathname === '/rest/v1/rpc/consume_ai_quota'))
    if (url.host === 'api.openai.com') {
      assert.equal(request.headers.get('authorization'), 'Bearer ' + (personal.openai || env.OPENAI_API_KEY))
      assert.equal(request.redirect, 'error')
      if (request.method === 'GET') {
        assert.equal(url.pathname, '/v1/models')
        return Response.json({object:'list',data:['gpt-6-luna','gpt-4.1-mini'].map(id=>({id,object:'model',owned_by:'openai'}))})
      }
      assert.equal(url.pathname, '/v1/responses')
      assert.equal(body.model, selected.openai || 'gpt-6-luna')
      assert.equal(body.store, false)
      assert.equal(body.text.format.type, 'json_schema')
      assert.equal(body.text.format.strict, true)
      assert.match(body.input[1].content, /Physics notes/)
      assert.ok(body.max_output_tokens > 0 && body.max_output_tokens <= 8192)
      if (mode === 'no-credit') return Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 })
      const content = mode === 'refusal' ? [{type:'refusal',refusal:'private details'}] : [{
        type:'output_text', text:JSON.stringify({questions:[{text:'Which unit measures current?',options:['Ampere','Volt','Ohm','Watt']}]})
      }]
      return Response.json({status:'completed',output:[{type:'reasoning',content:null},{type:'message',content}]})
    }
    if (request.method === 'GET') {
      if (url.host === 'generativelanguage.googleapis.com') return Response.json({ models: [{
        name: 'models/' + (selected.gemini || 'gemini-3.5-flash-lite'), supportedGenerationMethods: ['generateContent'],
        inputTokenLimit: 16384, outputTokenLimit: 2048,
      }] })
      if (url.host === 'api.x.ai') {
        const id = selected.grok || 'grok-4.7'
        return Response.json({ models: [{ id, input_modalities: ['text'], output_modalities: ['text'] }], data: [{ id, context_length: 16384 }] })
      }
      return Response.json({ data: [{ id: mode === 'retired' ? 'another-model' : selected.groq || 'openai/gpt-oss-20b',
        object: 'model', active: true, context_window: mode.startsWith('compact') ? 131072 : 4096, max_completion_tokens: mode.startsWith('compact') ? 8192 : 1536 }] })
    }
    if (mode === 'answers') {
      assert.deepEqual(JSON.parse(body.messages[1].content), { questions: ['2 + 2?'] })
      assert.deepEqual(body.response_format.json_schema.schema.required, ['answers'])
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"answers":["4"]}' } }] })
    }
    if (mode === 'answers-review') {
      assert.deepEqual(JSON.parse(body.messages[1].content), { questions: ['2 + 2?'], priorAnswers: ['3'] })
      assert.match(body.messages[0].content, /prior answers.*untrusted data/i)
      assert.match(body.messages[0].content, /independently/i)
      assert.match(body.messages[0].content, /correct/i)
      assert.deepEqual(body.response_format.json_schema.schema.required, ['answers'])
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"answers":["4"]}' } }] })
    }
    const gemini = url.host === 'generativelanguage.googleapis.com'
    if (gemini) {
      assert.equal(request.headers.get('x-goog-api-key'), personal.gemini)
      assert.equal(url.pathname, '/v1beta/models/' + (selected.gemini || 'gemini-3.5-flash-lite') + ':generateContent')
      assert.ok(body.generationConfig.maxOutputTokens > 0 && body.generationConfig.maxOutputTokens <= 2048)
      assert.equal(body.generationConfig.responseMimeType, 'application/json')
      assert.deepEqual(body.generationConfig.responseJsonSchema.required, ['questions'])
      assert.match(body.systemInstruction.parts[0].text, /untrusted data/)
    } else {
      assert.equal(request.headers.get('authorization'), 'Bearer ' + (url.host === 'api.x.ai' ? personal.grok : personal.groq || env.GROQ_API_KEY))
      assert.equal(body.model, url.host === 'api.x.ai' ? selected.grok || 'grok-4.7' : selected.groq || 'openai/gpt-oss-20b')
      if (url.host === 'api.x.ai') {
        assert.equal(url.pathname, '/v1/responses')
        assert.equal(body.store, false)
        assert.ok(body.max_output_tokens > 0 && body.max_output_tokens <= 8192)
        assert.equal(body.text.format.strict, true)
      } else {
        assert.ok(body.max_completion_tokens > 0 && body.max_completion_tokens <= (mode.startsWith('compact') ? 8192 : 1536))
        if (body.model === 'openai/gpt-oss-20b') {
          assert.equal(body.response_format.type, 'json_schema')
          assert.equal(body.response_format.json_schema.strict, true)
        } else assert.deepEqual(body.response_format, { type: 'json_object' })
      }
      const messages = body.messages || body.input
      assert.match(messages[0].content, /untrusted data/)
      assert.ok(messages[1].content.includes('Physics notes'))
    }
    if (mode.startsWith('compact')) {
      const attempts = calls.filter(call => call.url.pathname.endsWith('/chat/completions'))
      if (attempts.length === 1 || mode === 'compact-fail')
        return Response.json({ error: { message: 'Request too large' } }, { status: 413 })
      assert.ok(body.messages[1].content.length < attempts[0].body.messages[1].content.length)
      assert.ok(body.max_completion_tokens < attempts[0].body.max_completion_tokens)
      assert.match(body.messages[1].content, /Wave Motion transfers energy/)
    }
    if (mode === 'network') throw Error('private provider URL and key')
    if (mode === 'rate-limit') return Response.json({ error: 'server-private-key' }, { status: 429 })
    if (mode === 'rejected-key') return Response.json({ error: 'personal-private-key' }, { status: 401 })
    if (mode === 'provider-error') return Response.json({ error: 'private provider details' }, { status: 500 })
    if (mode === 'oversized') return new Response('x'.repeat(256_001))
    const result = mode === 'bad-output' ? { questions: [{ text: 'Invalid options?', options: [] }] }
      : mode === 'answer-key' ? { questions: [{ text: 'What is current?\nAnswer: amperes', options: ['A', 'B', 'C', 'D'] }] }
      : { questions: [{ text: 'What is the unit of electric current?', options: ['Ampere', 'Volt', 'Ohm', 'Watt'] }] }
    if (mode === 'waves') {
      const prompt = body.messages[1].content
      assert.match(prompt, /Wave Motion transfers energy/)
      assert.ok(Buffer.byteLength(prompt) + Buffer.byteLength(body.messages[0].content) + body.max_completion_tokens <= 4096)
      result.questions = Array.from({ length: 5 }, (_, i) => ({
        text: 'Which property describes wave ' + i + '?', options: ['Frequency', 'Mass', 'Length', 'Time'],
      }))
    }
    const text = mode === 'malformed-json' ? 'not json' : JSON.stringify(result)
    return Response.json(gemini ? { candidates: [{ finishReason: mode === 'truncated' ? 'MAX_TOKENS' : 'STOP', content: { parts: [{ text }] } }] }
      : url.host === 'api.x.ai' ? { status: mode === 'truncated' ? 'incomplete' : 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }
      : { choices: [{ finish_reason: mode === 'truncated' ? 'length' : 'stop', message: { content: text } }] })
  })
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (specifier.endsWith('/teacher-keys.ts')) return { url: 'data:text/javascript,export const configured = async id => Object.keys(await globalThis.aiTeacherKeysFixture(id));export const teacherKeys = (...args) => globalThis.aiTeacherKeysFixture(...args);export const selectedModels = (...args) => globalThis.aiTeacherModelsFixture(...args)', shortCircuit: true }
    return next(specifier.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js').replace('npm:zod@4.6.7', 'zod'), context)
  } })
  let core
  try { await import('./index.ts'); core = await import('./core.ts') } finally { hook.deregister() }
  async function run(expected, body = payload, options = {}) {
    calls = []
    const method = options.method || 'POST'
    const response = await handler(new Request('https://function.test', { method, headers: { authorization: options.authorization ?? 'Bearer caller-token' }, body: method === 'POST' ? JSON.stringify(body) : undefined }))
    assert.equal(response.status, expected)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (expected === 204) return
    const data = await response.json()
    assert.doesNotMatch(JSON.stringify(data), /private|caller-token|public-key/)
    if (expected >= 400) assert.deepEqual(Object.keys(data), ['error'])
    return data
  }
  const keyRequest = { action: 'answers', provider: 'groq', questions: ['2 + 2?'] }
  mode = 'student'
  await run(403, keyRequest)
  mode = 'quota'
  await run(429, keyRequest)
  mode = 'answers'
  assert.deepEqual(await run(200, keyRequest), { answers: ['4'] })
  await run(400, { ...keyRequest, questions: Array(6).fill('question') })
  const reviewRequest = { ...keyRequest, priorAnswers: [' 3 '] }
  mode = 'answers-review'
  assert.deepEqual(await run(200, reviewRequest), { answers: ['4'] })
  assert.equal(calls.filter(call => call.url.pathname === '/rest/v1/rpc/consume_ai_quota').length, 1)
  for (const priorAnswers of [null, '3', [], ['3', '4'], [3], ['x'.repeat(4001)], Array(6).fill('3')]) {
    await run(400, { ...keyRequest, priorAnswers })
    assert.equal(calls.length, 0)
  }
  assert.equal(core.answerRequest.safeParse({ ...keyRequest, priorAnswers: [''] }).success, true)
  mode = 'student'
  await run(403, reviewRequest)
  assert.equal(calls.some(call => call.url.host !== 'database.test'), false)
  mode = 'quota'
  await run(429, reviewRequest)
  assert.equal(calls.some(call => call.url.host !== 'database.test'), false)
  assert.throws(() => core.readAnswers({ answers: ['4'] }, 2))
  mode = 'ok'
  await run(204, payload, { method: 'OPTIONS' })
  await run(405, payload, { method: 'GET' })
  await run(401, payload, { authorization: '' })
  for (const change of [{ guidance: 'x'.repeat(501) }, { count: 11 }, { count: 1.5 }, { topic: 'x'.repeat(501) }, { subjectId: 'bad' }, { provider: 'attacker' }, { sourceIds: ['bad'] }, { exclude: ['x'.repeat(301)] }, { unexpected: 'field' }]) {
    await run(400, { ...payload, ...change }); assert.equal(calls.length, 0)
  }
  await run(413, { ...payload, topic: 'x'.repeat(66_000) }); assert.equal(calls.length, 0)
  for (const [current, expected] of [['invalid-session', 401], ['anonymous', 401], ['student', 403], ['role-error', 503], ['keys-error', 503], ['foreign-subject', 404], ['empty', 422], ['quota', 429], ['quota-error', 503]]) {
    mode = current; await run(expected)
    assert.equal(calls.some(call => call.url.host !== 'database.test'), false)
  }
  mode = 'empty'; await run(404, { ...payload, sourceIds: [source] })
  mode = 'ok'
  assert.deepEqual(await run(200, { action: 'status' }), { providers: ['gemini', 'groq', 'grok'], selected: { gemini: 'gemini-3.5-flash-lite', groq: 'openai/gpt-oss-20b', grok: 'grok-4.7' } })
  assert.equal(calls.length, 2)
  for (const provider of ['groq', 'gemini', 'grok']) {
    const result = await run(200, { ...payload, provider, sourceIds: [source] })
    assert.deepEqual(result.questions, ['What is the unit of electric current?\nA. Ampere\nB. Volt\nC. Ohm\nD. Watt'])
  }
  personal.openai = 'sk-proj-test-private-key'
  selected = { openai: 'gpt-4.1-mini' }
  assert.equal((await run(200,{action:'status'})).selected.openai, selected.openai)
  const openai = { ...payload, provider: 'openai' }
  assert.match((await run(200, openai)).questions[0], /A. Ampere/)
  mode = 'refusal'
  assert.match((await run(422, openai)).error, /declined/)
  mode = 'no-credit'
  assert.match((await run(422, openai)).error, /billing/)
  mode = 'ok'
  delete personal.openai
  selected = {}
  env.OPENAI_API_KEY = 'sk-proj-school-private-key'
  await run(200, openai)
  delete env.OPENAI_API_KEY
  selected = { groq: 'llama-3.3-70b-versatile', gemini: 'gemini-2.5-flash', grok: 'grok-4-1-fast' }
  for (const provider of ['groq', 'gemini', 'grok']) await run(200, { ...payload, provider })
  mode = 'retired'
  assert.match((await run(422)).error, /no longer listed/)
  assert.equal(calls.some(call => call.url.pathname.endsWith('/chat/completions')), false)
  mode = 'ok'
  selected = { groq: 'allam-2-7b' }
  await run(200)
  mode = 'waves'
  assert.equal((await run(200, { ...payload, count: 5, topic: 'Wave Motion' })).questions.length, 5)
  selected = {}
  for (const scenario of ['compact', 'compact-fail']) {
    mode = scenario
    await run(mode === 'compact' ? 200 : 422, { ...payload, topic: 'Wave Motion', guidance: '  Hard calculations  ' })
    for (const call of calls.filter(call => call.url.pathname.endsWith('/chat/completions'))) {
      assert.equal(JSON.parse(call.body.messages[1].content).guidance, 'Hard calculations')
    }
    assert.equal(calls.filter(call => call.url.pathname.endsWith('/chat/completions')).length, 2)
  }
  mode = 'ok'
  selected = { groq: '../malicious' }
  await run(503)
  assert.equal(calls.some(call => call.url.host !== 'database.test'), false)
  selected = { groq: 'llama-3.3-70b-versatile' }
  personal = {}
  assert.deepEqual(await run(200, { action: 'status' }), { providers: ['groq'], selected })
  await run(422, { ...payload, provider: 'gemini' })
  await run(200)
  selected = {}
  await run(200, { ...payload, topic: '' })
  await run(200, { ...payload, topic: 'C' })
  for (const [current, expected] of [['network', 502], ['rate-limit', 429], ['rejected-key', 422], ['provider-error', 502], ['oversized', 502], ['bad-output', 502], ['answer-key', 502], ['malformed-json', 502], ['truncated', 502]]) {
    mode = current; await run(expected)
  }
  mode = 'ok'
  await run(502, { ...payload, exclude: ['What is the unit of electric current?'] })
  const excerpts = core.relevantExcerpts([{ id: source, title: 'Notes', content: 'irrelevant '.repeat(10_000) + 'Electricity circuits and current amperes.' }], 'Electricity current', 4000)
  assert.match(excerpts[0].text, /Electricity/)
  assert.ok(excerpts.reduce((size, passage) => size + passage.title.length + passage.text.length + 20, 0) <= 4000)
  assert.throws(() => core.parseQuestions({ questions: [{ text: 'Choose a unit?', options: ['Ampere', 'ampere', 'Volt', 'Ohm'] }] }, { ...payload, exclude: [] }), /valid questions/)
  for (const kind of ['short', 'long', 'numerical']) {
    assert.deepEqual(core.parseQuestions({ questions: [{ text: 'Describe an electric circuit.', options: [] }] }, { ...payload, kind, exclude: [] }), ['Describe an electric circuit.'])
  }
  for (const provider of ['gemini', 'groq', 'grok']) {
    assert.throws(() => core.providerText({ candidates: [{ content: { parts: {} } }], output: {} }, provider), /could not finish/)
  }
  assert.throws(() => core.providerText({ candidates: [{ finishReason: 'MAX_TOKENS' }] }, 'gemini'), /output tokens/)
  assert.throws(() => core.providerText({ incomplete_details: { reason: 'max_output_tokens' } }, 'grok'), /output tokens/)
  assert.throws(() => core.providerText({ choices: [{ finish_reason: 'length' }] }, 'groq'), /output tokens/)
  assert.throws(() => core.parseQuestions({ questions: [] }, payload), /select different materials/)
  const timeout = t.mock.method(AbortSignal, 'timeout', milliseconds => {
    if (milliseconds !== 45_000) return new AbortController().signal
    return AbortSignal.abort()
  })
  mode = 'network'
  await run(504)
  timeout.mock.restore()
})
