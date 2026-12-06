import assert from 'node:assert/strict'
import test from 'node:test'
import { getCatalog } from '../_shared/model-catalog.ts'
import { listModels } from './verify.ts'
import { isModelId, providerModel } from '../_shared/provider-config.ts'

const key = 'synthetic-secret-key'
const gemini = id => ({ name: `models/${id}`, supportedGenerationMethods: ['generateContent'] })
const groq = id => ({ id, object: 'model', active: true })
const grok = id => ({ id, object: 'model', input_modalities: ['text', 'image'], output_modalities: ['text'], aliases: [] })

test('catalogs authenticate only fixed GET endpoints and return sorted compatible model IDs', async t => {
  let provider = 'gemini'
  const endpoints = {
    gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
    groq: 'https://api.groq.com/openai/v1/models',
    grok: 'https://api.x.ai/v1/language-models',
    openai: 'https://api.openai.com/v1/models',
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://api.x.ai/v1/models') return Response.json({ data: [] })
    assert.equal(url, endpoints[provider])
    assert.equal(init.method, 'GET')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, undefined)
    assert.ok(init.signal instanceof AbortSignal)
    assert.deepEqual(init.headers, provider === 'gemini' ? { 'x-goog-api-key': key } : { Authorization: `Bearer ${key}` })
    assert.equal(url.includes(key), false)
    const rows = provider === 'gemini'
      ? [gemini('gemini-pro'), gemini('gemini-flash'), gemini('gemini-pro'), gemini('gemini-tts'), gemini('gemini-image'), { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }, gemini('../invalid')]
      : provider === 'groq'
        ? [groq('openai/gpt-oss-20b'), groq('llama-instant'), groq('whisper-large-v3'), groq('canopylabs/orpheus'), groq('llama-guard'), { ...groq('inactive'), active: false }, groq('../invalid')]
        : provider === 'grok'
          ? [{ ...grok('grok-pro'), object: undefined, input_modalities: ['TEXT'], output_modalities: ['TEXT'] }, { ...grok('grok-fast'), aliases: ['grok-latest', '../invalid'] }, { ...grok('image'), output_modalities: ['image'] }, { ...grok('speech'), input_modalities: ['audio'] }]
          : ['gpt-6-luna', 'gpt-4.1-mini', 'gpt-4o-audio-preview', 'gpt-image-1', 'text-embedding-3-small', 'gpt-4o-2024-05-13', 'gpt-5-chat-latest', 'gpt-5-pro', 'o1-mini', 'o3-deep-research'].map(id => ({ id, object: 'model' }))
    return Response.json({ [provider === 'groq' || provider === 'openai' ? 'data' : 'models']: [...rows, null, 'invalid'] })
  })
  assert.deepEqual(await listModels(provider, key), ['gemini-flash', 'gemini-pro'])
  provider = 'groq'
  assert.deepEqual(await listModels(provider, key), ['llama-instant', 'openai/gpt-oss-20b'])
  provider = 'grok'
  assert.deepEqual(await listModels(provider, key), ['grok-fast', 'grok-latest', 'grok-pro'])
  provider = 'openai'
  assert.deepEqual(await listModels(provider, key), ['gpt-4.1-mini', 'gpt-6-luna'])
})

test('Gemini follows bounded tokens without forwarding URLs or secrets', async t => {
  let calls = 0
  const token = 'https://attacker.test/path?secret=x&next=2'
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++
    const parsed = new URL(url)
    assert.equal(parsed.origin, 'https://generativelanguage.googleapis.com')
    assert.equal(parsed.pathname, '/v1beta/models')
    assert.equal(parsed.searchParams.get('pageSize'), '100')
    assert.equal(parsed.searchParams.get('pageToken'), calls === 1 ? null : token)
    assert.equal(init.headers['x-goog-api-key'], key)
    return Response.json({ models: [gemini(calls === 1 ? 'z-model' : 'a-model')], ...(calls === 1 ? { nextPageToken: token } : {}) })
  })
  assert.deepEqual(await listModels('gemini', key), ['a-model', 'z-model'])
  assert.equal(calls, 2)
  calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ models: [gemini('model')], nextPageToken: 'repeat' }) })
  await assert.rejects(listModels('gemini', key), { status: 502 })
  assert.equal(calls, 2)
  calls = 0
  t.mock.method(globalThis, 'fetch', async () => Response.json({ models: [gemini('model')], nextPageToken: String(++calls) }))
  await assert.rejects(listModels('gemini', key), { status: 502 })
  assert.equal(calls, 10)
})

test('catalog errors are sanitized and do not expose keys or provider bodies', async t => {
  let mode = 401
  t.mock.method(globalThis, 'fetch', async () => {
    if (mode === 'network') throw Error(key)
    if (mode === 'invalid-json') return new Response(key)
    if (mode === 'oversized') return new Response(key.repeat(30_000))
    if (mode === 'malformed') return Response.json({ models: {} })
    if (mode === 'empty') return Response.json({ models: [] })
    if (mode === 'empty-body') return new Response(null)
    if (mode === 'token') return Response.json({ models: [gemini('model')], nextPageToken: 3 })
    return new Response(key, { status: mode })
  })
  for (const [failure, status] of [[400, 422], [401, 422], [403, 422], [404, 502], [429, 429], [500, 502], [302, 502], ['network', 502], ['invalid-json', 502], ['oversized', 502], ['malformed', 502], ['empty', 422], ['empty-body', 502], ['token', 502]]) {
    mode = failure
    await assert.rejects(listModels('gemini', key), error => {
      assert.equal(error.status, status)
      assert.equal(error.message.includes(key), false)
      return true
    })
  }
  t.mock.method(AbortSignal, 'timeout', milliseconds => { assert.equal(milliseconds, 10_000); return AbortSignal.abort() })
  t.mock.method(globalThis, 'fetch', async (_url, init) => init.signal.throwIfAborted())
  await assert.rejects(listModels('gemini', key), { status: 504 })
})

test('invalid or mismatched key formats fail before network requests', async t => {
  t.mock.method(globalThis, 'fetch', () => { assert.fail('No request should be made') })
  for (const invalid of ['', 'short', 'contains spaces here', 'x'.repeat(1025), 'newline\nsecret']) {
    await assert.rejects(listModels('gemini', invalid), { status: 400 })
  }
  for (const [prefix, owner] of [['AIza', 'gemini'], ['gsk_', 'groq'], ['xai-', 'grok'], ['sk-proj-', 'openai']]) {
    for (const provider of ['gemini', 'groq', 'grok', 'openai']) {
      if (provider !== owner) await assert.rejects(listModels(provider, prefix + 'synthetic-fixture'), { status: 422 })
    }
  }
})

test('OpenAI uses documented family budgets and recommends an available economical model', async t => {
  let ids = ['gpt-6-luna', 'gpt-4.1-mini', 'gpt-4o-mini', 'gpt-5-mini', 'gpt-6.2-sol', 'gpt-6-luna-2026-06-01', 'gpt-6.9-luna']
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/models')
    assert.equal(init.headers.Authorization, 'Bearer sk-proj-synthetic-secret')
    return Response.json({ data: ids.map(id => ({ id, object: 'model' })) })
  })
  let models = await getCatalog('openai', 'sk-proj-synthetic-secret')
  assert.deepEqual(models.filter(model => model.recommended).map(model => model.id), ['gpt-6-luna'])
  assert.deepEqual(models.find(model => model.id === 'gpt-6-luna'), {
    id: 'gpt-6-luna', context: 1_000_000, output: 100_000, estimated: true, recommended: true,
  })
  assert.equal(models.find(model => model.id === 'gpt-4o-mini').output, 16384)
  assert.equal(models.find(model => model.id === 'gpt-4.1-mini').context, 1_000_000)
  assert.equal(models.find(model => model.id === 'gpt-5-mini').context, 400_000)
  assert.equal(models.find(model => model.id === 'gpt-6.9-luna').context, 4096)
  assert.equal(models.find(model => model.id === 'gpt-6.9-luna').output, 2048)
  assert.ok(models.every(model => model.estimated))
  ids = ['gpt-4.1-mini-2025-04-14', 'gpt-4o-mini']
  models = await getCatalog('openai', 'sk-proj-synthetic-secret')
  assert.deepEqual(models.filter(model => model.recommended).map(model => model.id), ['gpt-4.1-mini-2025-04-14'])
  assert.equal(providerModel('openai', () => undefined), 'gpt-6-luna')
})

test('catalog and configured models share the same safe model ID rules', () => {
  assert.equal(isModelId('groq', 'openai/gpt-oss-20b'), true)
  assert.equal(isModelId('gemini', 'gemini-flash'), true)
  assert.equal(isModelId('gemini', 'models/gemini-flash'), false)
  for (const value of ['', '../redirect', 'https://attacker.test', 'model?key=x', 'model#fragment', 'a//b', 'a/../b', 'a'.repeat(101), null]) {
    assert.equal(isModelId('groq', value), false)
    if (typeof value === 'string' && value) assert.throws(() => providerModel('groq', () => value), { status: 503 })
  }
  assert.equal(providerModel('groq', () => 'namespace/model'), 'namespace/model')
})

test('catalog metadata uses provider limits and conservatively bounds missing values', async t => {
  let rows
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'https://api.x.ai/v1/models')
      return Response.json({ data: [{ id: 'grok-fast', context_length: 131072 }] })
    return Response.json({ models: rows, data: rows })
  })
  rows = [{ ...gemini('gemini-3-flash'), inputTokenLimit: 1048576, outputTokenLimit: 65536 }]
  assert.deepEqual(await getCatalog('gemini', key), [{
    id: 'gemini-3-flash', context: 1048576, output: 65536, recommended: true, estimated: false,
  }])
  rows = [{ ...groq('allam-2-7b'), context_window: 4096, max_completion_tokens: 4096 },
    { ...groq('openai/gpt-oss-20b'), context_window: 131072, max_completion_tokens: 32768 },
    { ...groq('unknown'), context_window: -1, max_completion_tokens: Infinity }]
  assert.deepEqual(await getCatalog('groq', key), [
    { id: 'allam-2-7b', context: 4096, output: 4096, recommended: false, estimated: false },
    { id: 'openai/gpt-oss-20b', context: 131072, output: 32768, recommended: true, estimated: false },
    { id: 'unknown', context: 4096, output: 2048, recommended: false, estimated: true },
  ])
  rows = [{ ...grok('grok-fast'), aliases: ['grok-fast-latest'] }, grok('grok-future-fast')]
  assert.deepEqual(await getCatalog('grok', key), [
    { id: 'grok-fast', context: 131072, output: 2048, recommended: true, estimated: true },
    { id: 'grok-fast-latest', context: 131072, output: 2048, recommended: true, estimated: true },
    { id: 'grok-future-fast', context: 4096, output: 2048, recommended: true, estimated: true },
  ])
})

test('Gemini safety budget honors small separate input and output ceilings', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ models: [{
    ...gemini('small-flash'), inputTokenLimit: 1024, outputTokenLimit: 2048,
  }] }))
  const [model] = await getCatalog('gemini', key)
  assert.equal(model.context, 1024)
  assert.equal(model.output, 1024)
  assert.equal(model.recommended, false)
})

test('optional xAI limits failure preserves successful discovery and available limits', async t => {
  let failure = true
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'https://api.x.ai/v1/models') {
      if (failure) return Response.json({ error: key }, { status: 503 })
      return Response.json({ data: [{ id: 'grok-fast', context_length: 65536 }] })
    }
    return Response.json({ models: [{ ...grok('grok-fast'), context_length: 32768,
      max_output_tokens: 8192, aliases: ['grok-fast-latest'] }] })
  })
  let result = await getCatalog('grok', key)
  assert.ok(result.every(model => model.context === 32768 && model.output === 8192 && !model.estimated))
  failure = false
  result = await getCatalog('grok', key)
  assert.ok(result.every(model => model.context === 65536 && model.output === 8192 && !model.estimated))
})
