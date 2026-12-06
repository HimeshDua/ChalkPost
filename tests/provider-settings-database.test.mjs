import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('provider preferences protect secrets and save keys and models atomically', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const teacher = '00000000-0000-0000-0000-000000000001'
  const student = '00000000-0000-0000-0000-000000000002'
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create table auth.users(id uuid primary key);
    create table public.memberships(user_id uuid,role text);
  `)
  for (const filename of ['20261205180500_teacher_provider_keys.sql', '20261205215118_teacher_provider_models.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + filename, import.meta.url), 'utf8'))
  }
  await db.query('insert into auth.users values ($1),($2)', [teacher, student])
  await db.query("insert into public.memberships values ($1,'teacher'),($2,'student')", [teacher, student])
  const save = (owner, provider, cipher, model, keep = false, remove = false) => db.query(
    'select public.write_teacher_provider($1,$2,$3,$4,$5,$6)', [owner, provider, cipher, model, keep, remove])
  const keyRows = () => db.query('select * from public.teacher_key_records($1)', [teacher]).then(r => r.rows)
  const modelRows = () => db.query('select * from public.teacher_model_records($1)', [teacher]).then(r => r.rows)
  const cipher = 'encrypted-placeholder'.repeat(3)
  await db.exec('set role service_role')
  await save(teacher, 'groq', cipher, 'openai/gpt-oss-20b')
  // Apply the additive migration to a database which already has saved data.
  await db.exec('reset role')
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002744_openai_provider.sql', import.meta.url), 'utf8'))
  await db.exec('set role service_role')
  assert.deepEqual(await keyRows(), [{ provider: 'groq', ciphertext: cipher }])
  assert.deepEqual(await modelRows(), [{ provider: 'groq', model: 'openai/gpt-oss-20b' }])
  await save(teacher, 'groq', null, 'llama-3.3-70b-versatile', true)
  assert.equal((await keyRows())[0].ciphertext, cipher)
  // School key users can select a model without storing a personal key.
  await save(teacher, 'gemini', null, 'gemini-2.5-flash', true)
  assert.equal((await keyRows()).length, 1)
  assert.equal((await modelRows()).length, 2)
  for (const model of ['../unsafe', 'valid/../unsafe', 'a'.repeat(101), null]) {
    await assert.rejects(save(teacher, 'groq', 'replacement-secret'.repeat(3), model))
    assert.equal((await keyRows())[0].ciphertext, cipher)
    assert.equal((await modelRows()).find(r => r.provider === 'groq').model, 'llama-3.3-70b-versatile')
  }
  await assert.rejects(save(teacher, 'gemini', cipher, 'invalid/slash'))
  await assert.rejects(save(student, 'groq', cipher, 'model'), /Teacher access required/)
  await assert.rejects(save(teacher, 'attacker', cipher, 'model'), /Invalid provider/)
  await save(teacher, 'groq', null, null, false, true)
  assert.deepEqual(await keyRows(), [])
  assert.deepEqual(await modelRows(), [{ provider: 'gemini', model: 'gemini-2.5-flash' }])
  await save(teacher, 'openai', cipher, 'gpt-5-mini')
  assert.equal((await keyRows()).find(row => row.provider === 'openai').ciphertext, cipher)
  await save(teacher, 'openai', null, 'gpt-5-nano', true)
  assert.equal((await modelRows()).find(row => row.provider === 'openai').model, 'gpt-5-nano')
  await assert.rejects(save(teacher, 'openai', 'new-ciphertext'.repeat(4), '../invalid'))
  assert.equal((await keyRows()).find(row => row.provider === 'openai').ciphertext, cipher)
  assert.equal((await modelRows()).find(row => row.provider === 'openai').model, 'gpt-5-nano')
  await assert.rejects(save(student, 'openai', cipher, 'gpt-5-mini'), /Teacher access required/)
  await save(teacher, 'openai', null, null, false, true)
  assert.equal((await keyRows()).some(row => row.provider === 'openai'), false)
  assert.equal((await modelRows()).some(row => row.provider === 'openai'), false)
  // Model-only preferences also support the shared OpenAI school key.
  await save(teacher, 'openai', null, 'gpt-5-mini', true)
  assert.equal((await keyRows()).some(row => row.provider === 'openai'), false)
  assert.equal((await modelRows()).find(row => row.provider === 'openai').model, 'gpt-5-mini')
  await db.query('select public.write_teacher_key($1,$2,$3)', [teacher, 'openai', cipher])
  assert.equal((await keyRows()).find(row => row.provider === 'openai').ciphertext, cipher)
  await assert.rejects(db.query('select public.write_teacher_key($1,$2,$3)', [teacher, 'unknown', null]), /Invalid provider/)
  await assert.rejects(db.query('select public.write_teacher_key($1,$2,$3)', [student, 'openai', cipher]), /Teacher access required/)
  for (const role of ['authenticated', 'anon']) {
    await db.exec('reset role; set role ' + role)
    await assert.rejects(keyRows(), /permission denied/)
    await assert.rejects(modelRows(), /permission denied/)
    await assert.rejects(save(teacher, 'openai', cipher, 'gpt-5-mini'), /permission denied/)
    await assert.rejects(db.query('select public.write_teacher_key($1,$2,$3)', [teacher, 'openai', cipher]), /permission denied/)
    await assert.rejects(db.query('select * from private.teacher_provider_models'), /permission denied/)
  }
})
