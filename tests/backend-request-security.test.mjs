import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { boundedJson } from '../supabase/functions/_shared/bounded-json.ts'

const utf8 = new TextEncoder()

test('bounded JSON counts UTF-8 bytes and stops consuming an oversized stream', async () => {
  const value = JSON.stringify({ name: 'é' })
  const bytes = utf8.encode(value)
  assert.deepEqual(await boundedJson(new Response(bytes), bytes.length), { name: 'é' })
  await assert.rejects(boundedJson(new Response(bytes), value.length), { status: 413 })

  let reads = 0, cancelled = false
  const stream = new ReadableStream({
    pull(controller) {
      reads++
      controller.enqueue(new Uint8Array(1024))
    },
    cancel() { cancelled = true },
  }, { highWaterMark: 0 })
  await assert.rejects(boundedJson(new Response(stream), 2048), { status: 413 })
  assert.equal(reads, 3)
  assert.equal(cancelled, true)
  await assert.rejects(boundedJson(new Response(null), 2048), { status: 400 })
  await assert.rejects(boundedJson(new Response('{'), 2048), SyntaxError)
})

test('account and provider handlers reject oversized streams before any upstream request', async (t) => {
  const originalDeno = globalThis.Deno
  let handler
  globalThis.Deno = { env: { get: () => undefined }, serve: (fn) => { handler = fn } }
  t.after(() => { globalThis.Deno = originalDeno })
  t.mock.method(globalThis, 'fetch', () => assert.fail('Oversized requests must not reach Auth or the database'))
  const hook = registerHooks({
    resolve: (specifier, context, next) => next(
      specifier.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js'),
      context,
    ),
  })
  t.after(() => hook.deregister())

  for (const [name, limit] of [['create-student', 4096], ['reset-student-password', 4096], ['teacher-providers', 2048]]) {
    await import(`../supabase/functions/${name}/index.ts`)
    let reads = 0, cancelled = false
    const stream = new ReadableStream({
      pull(controller) {
        reads++
        controller.enqueue(utf8.encode('x'.repeat(1024)))
      },
      cancel() { cancelled = true },
    }, { highWaterMark: 0 })
    const request = new Request(`https://example.test/${name}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer unverified-token', 'Content-Length': '1' },
      body: stream, duplex: 'half',
    })
    const response = await handler(request)
    assert.equal(response.status, 413, name)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(cancelled, true, name)
    assert.equal(reads, limit / 1024 + 1, name)
    assert.deepEqual(Object.keys(await response.json()), ['error'])
  }
})
