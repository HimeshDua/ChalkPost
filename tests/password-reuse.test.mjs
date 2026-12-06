import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

test('only the service can compare the exact current student password', async t => {
  const db = new PGlite({ extensions: { pgcrypto } })
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create schema extensions;
    grant usage on schema private to service_role;
    create table auth.users (id uuid primary key, encrypted_password text);
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261205210534_check_student_password_reuse.sql', import.meta.url), 'utf8'))
  const id = '11111111-1111-1111-1111-111111111111'
  const candidate = ' River café copper '
  await db.query("insert into auth.users values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4)))", [id, candidate])
  const check = async value => (await db.query('select public.student_password_matches($1,$2) as matches', [id, value])).rows[0].matches
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role)
    await assert.rejects(check(candidate), /permission denied/)
    await db.exec('reset role')
  }
  await db.exec('set role service_role')
  assert.equal(await check(candidate), true)
  assert.equal(await check(candidate.trim()), false)
  assert.equal(await check('another valid password'), false)
  await db.exec("reset role; update auth.users set encrypted_password = 'unsupported'; set role service_role")
  await assert.rejects(check(candidate), /Unsupported password format/)
})
