import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { unseal } from '../_shared/key-crypto.ts'

test('provider settings use verified teacher identity and never return key material', async (t) => {
  const teacher = '11111111-1111-1111-1111-111111111111'
  const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')
  const env = {
    SUPABASE_URL: 'https://example.test',
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"public-fixture"}',
    SUPABASE_SECRET_KEYS: '{"default":"service-fixture"}',
    CHALKPOST_KEY_SECRET: secret,
  }
  const plaintext = 'provider-key-fixture-only'
  let handler, mode = 'ok', calls = [], ciphertext, selectedModel
  const originalDeno = globalThis.Deno
  globalThis.Deno = { env: { get: (name) => env[name] }, serve: (fn) => { handler = fn } }
  t.after(() => { globalThis.Deno = originalDeno })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const body = request.body ? await request.json() : null
    calls.push(url.pathname)
    if (url.pathname === '/auth/v1/user') {
      assert.equal(request.headers.get('authorization'), 'Bearer caller-token')
      if (mode === 'invalid') return Response.json({ error_code: 'bad_jwt' }, { status: 401 })
      if (mode === 'auth-unavailable') return Response.json({ message: 'Unavailable' }, { status: 503 })
      if (mode === 'auth-rate-limited') return Response.json({ code: 'over_request_rate_limit' }, { status: 429 })
      return Response.json({ id: teacher, is_anonymous: mode === 'anonymous' })
    }
    if (url.pathname === '/rest/v1/memberships') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + teacher)
      assert.equal(url.searchParams.get('role'), 'eq.teacher')
      return Response.json(mode === 'student' ? [] : [{ role: 'teacher' }])
    }
    if (url.host === 'generativelanguage.googleapis.com') {
      assert.equal(request.method, 'GET')
      assert.equal(request.redirect, 'error')
      assert.equal(request.headers.get('x-goog-api-key'), ciphertext ? plaintext : env.GEMINI_API_KEY || plaintext)
      assert.equal(request.headers.has('authorization'), false)
      if (mode === 'rejected') return Response.json({ error: plaintext }, { status: 403 })
      return Response.json({ models: ['gemini-3.5-flash-lite', 'gemini-other'].map(id => ({ name: 'models/' + id, supportedGenerationMethods: ['generateContent'] })) })
    }
    assert.equal(request.headers.get('apikey'), 'service-fixture')
    assert.equal(body.p_owner, teacher)
    if (url.pathname === '/rest/v1/rpc/write_teacher_provider') {
      assert.equal(body.p_provider, 'gemini')
      selectedModel = body.p_model
      if (body.p_ciphertext !== null || !selectedModel) ciphertext = body.p_ciphertext
      if (ciphertext !== null) assert.equal(await unseal(secret, teacher, 'gemini', ciphertext), plaintext)
      return Response.json(null)
    }
    if (url.pathname === '/rest/v1/rpc/teacher_model_records')
      return Response.json(selectedModel ? [{ provider: 'gemini', model: selectedModel }] : [])
    assert.equal(url.pathname, '/rest/v1/rpc/teacher_key_records')
    return Response.json(ciphertext ? [{ provider: 'gemini', ciphertext }] : [])
  })
  const hook = registerHooks({ resolve: (s, c, next) => next(
    s.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js'), c,
  ) })
  try { await import('./index.ts') } finally { hook.deregister() }
  async function run(status, body = { action: 'save', provider: 'gemini', key: plaintext, owner: 'attacker' }) {
    calls = []
    const response = await handler(new Request('https://example.test/teacher-providers', {
      method: 'POST', headers: { Authorization: 'Bearer caller-token' }, body: JSON.stringify(body),
    }))
    assert.equal(response.status, status)
    const text = await response.text()
    for (const value of [plaintext, secret, 'service-fixture']) assert.equal(text.includes(value), false)
    if (ciphertext) assert.equal(text.includes(ciphertext), false)
    const result = JSON.parse(text)
    if (result.models) {
      assert.deepEqual(result.modelInfo.map(model => model.id), result.models)
      assert.ok(result.modelInfo.every(model => model.context >= model.output && model.estimated))
      delete result.modelInfo
    }
    return result
  }
  for (const [current, status] of [['invalid', 401], ['anonymous', 401], ['student', 403]]) {
    mode = current
    await run(status)
    assert.equal(calls.some((path) => path.includes('/rpc/')), false)
  }
  for (const current of ['auth-unavailable', 'auth-rate-limited']) {
    mode = current
    const result = await run(503, { action: 'status' })
    assert.equal(result.error, 'Could not verify your session. Try again shortly.')
    assert.deepEqual(calls, ['/auth/v1/user'])
  }
  mode = 'ok'
  for (const action of [['test'], ['save'], {}, null, 'unknown']) {
    await run(400, { action, provider: 'gemini', key: plaintext })
    assert.equal(calls.some(path => path.includes('/rpc/') || path.startsWith('/v1beta/')), false)
  }
  const models = ['gemini-3.5-flash-lite', 'gemini-other']
  const discovery = await run(200, { action: 'models', provider: 'gemini', key: plaintext })
  assert.deepEqual(discovery.models, models)
  assert.equal(ciphertext, undefined)
  await run(422, { action: 'save', provider: 'gemini', key: plaintext, model: 'unlisted' })
  assert.equal(ciphertext, undefined)
  const legacy = await run(200)
  assert.equal(legacy.selected.gemini, models[0])
  assert.ok(calls.indexOf('/v1beta/models') < calls.indexOf('/rest/v1/rpc/write_teacher_provider'))
  const saved = ciphertext
  const selected = { gemini: 'gemini-other' }
  assert.deepEqual((await run(200, { action: 'save', provider: 'gemini', model: selected.gemini })).selected, selected)
  assert.equal(ciphertext, saved)
  mode = 'rejected'
  await run(422)
  assert.equal(ciphertext, saved)
  assert.equal(calls.includes('/rest/v1/rpc/write_teacher_provider'), false)
  mode = 'ok'
  assert.deepEqual(await run(200, { action: 'status' }), { personal: ['gemini'], shared: [], selected })
  assert.equal(calls.some(path => path.startsWith('/v1beta/')), false)
  env.GEMINI_API_KEY = 'shared-key-fixture-only'
  assert.deepEqual(await run(200, { action: 'test', provider: 'gemini', key: 'ignored-attacker-key' }), { personal: ['gemini'], shared: ['gemini'], verified: 'gemini', models, selected })
  assert.equal(calls.includes('/rest/v1/rpc/write_teacher_provider'), false)
  mode = 'rejected'
  await run(422, { action: 'test', provider: 'gemini' })
  assert.equal(calls.filter(path => path.startsWith('/v1beta/')).length, 1)
  mode = 'ok'
  assert.deepEqual(await run(200, { action: 'remove', provider: 'gemini' }), { personal: [], shared: ['gemini'], selected: {} })
  assert.equal(calls.some(path => path.startsWith('/v1beta/')), false)
  assert.deepEqual(await run(200, { action: 'test', provider: 'gemini' }), { personal: [], shared: ['gemini'], verified: 'gemini', models, selected: {} })
  assert.equal(calls.includes('/rest/v1/rpc/write_teacher_provider'), false)
  delete env.GEMINI_API_KEY
  await run(422, { action: 'test', provider: 'gemini' })
  assert.equal(calls.some(path => path.startsWith('/v1beta/')), false)
  assert.deepEqual(await run(200, { action: 'remove', provider: 'gemini' }), { personal: [], shared: [], selected: {} })
})
