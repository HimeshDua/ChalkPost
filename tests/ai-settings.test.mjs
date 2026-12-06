import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { seal, unseal } from '../supabase/functions/_shared/key-crypto.ts'
import { batch, hints, requestedCount, uniqueQuestions } from '../src/features/ai/generation.ts'

test('generation respects remaining space and rejects malformed counts', () => {
  for (const value of ['', '0', '101', '1.5', '1e1', '-1', ' 5'])
    assert.equal(requestedCount(value, 100), 0)
  assert.equal(requestedCount('100', 100), 100)
  assert.equal(requestedCount('4', 3), 0)
})
test('review preserves option lines and removes repeated questions', () => {
  const mcq = 'Choose one\nA. North\nB. South'
  assert.deepEqual(uniqueQuestions(['First'], [' FIRST ', mcq, mcq.toUpperCase()]), [mcq])
  assert.equal(batch.safeParse({ questions: [' '] }).success, false)
  assert.equal(batch.safeParse({ questions: ['x'.repeat(4001)] }).success, false)
  assert.ok(Buffer.byteLength(JSON.stringify(hints(Array(100).fill('😀'.repeat(500))))) < 43000)
})
test('keys are randomized, tamper resistant and bound to teacher and provider', async () => {
  const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')
  const value = crypto.randomUUID()
  const blob = await seal(secret, 'teacher', 'gemini', value)
  assert.notEqual(blob, await seal(secret, 'teacher', 'gemini', value))
  assert.equal(await unseal(secret, 'teacher', 'gemini', blob), value)
  await assert.rejects(unseal(secret, 'other', 'gemini', blob))
  await assert.rejects(unseal(secret, 'teacher', 'groq', blob))
  await assert.rejects(unseal(secret, 'teacher', 'gemini', blob.slice(0, -6)))
})
test('only service role can access encrypted records and only for active teachers', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(
    'create role anon; create role authenticated; create role service_role; create schema private; create schema auth; create table auth.users(id uuid primary key); create table public.memberships(user_id uuid,role text);',
  )
  await db.exec(
    await readFile(
      new URL('../supabase/migrations/20261205180500_teacher_provider_keys.sql', import.meta.url),
      'utf8',
    ),
  )
  const id = crypto.randomUUID()
  await db.query('insert into auth.users values ($1)', [id])
  const write = () =>
    db.query("select public.write_teacher_key($1,'gemini',$2)", [id, 'x'.repeat(50)])
  await db.exec('set role service_role')
  await assert.rejects(write(), { code: '42501' })
  await db.exec('reset role')
  await db.query("insert into public.memberships values ($1,'teacher')", [id])
  await db.exec('set role service_role')
  await write()
  const read = () => db.query('select * from public.teacher_key_records($1)', [id])
  assert.equal((await read()).rows.length, 1)
  for (const role of ['authenticated', 'anon']) {
    await db.exec('set role ' + role)
    await assert.rejects(read(), { code: '42501' })
    await assert.rejects(write(), { code: '42501' })
  }
  await db.exec('reset role; delete from public.memberships; set role service_role')
  assert.equal((await read()).rows.length, 0)
})

test('100 questions use ten bounded requests and resume after a provider error', async () => {
  const { generateBatches } = await import('../src/features/ai/generation.ts')
  let completed = [],
    calls = 0
  const options = {
    total: 100,
    existing: [],
    signal: new AbortController().signal,
    accept: (all) => {
      completed = all
    },
    request: async (count) => {
      assert.equal(count, 10)
      calls++
      if (calls === 3) throw Error('quota')
      return Array.from({ length: count }, (_, i) => 'Question ' + (completed.length + i))
    },
  }
  await assert.rejects(generateBatches({ ...options, completed }), /quota/)
  assert.equal(completed.length, 20)
  await generateBatches({ ...options, completed })
  assert.equal(completed.length, 100)
  assert.equal(calls, 11)
})
test('cancellation ignores late responses and never appends them', async () => {
  const { generateBatches } = await import('../src/features/ai/generation.ts')
  const c = new AbortController()
  await generateBatches({
    total: 1,
    existing: [],
    completed: [],
    signal: c.signal,
    request: async () => {
      c.abort()
      return ['Late']
    },
    accept: () => assert.fail('unexpected append'),
  })
})
