import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('the Auth token hook checks teacher membership for email sign-in and recovery', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  const [teacher, student, outsider, classroom, otherClass] = [1, 2, 3, 4, 5].map(id)
  await db.exec(`
    create role anon; create role authenticated;
    create role service_role bypassrls; create role supabase_auth_admin;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `)
  for (const file of [
    '20261205000000_manual_tests.sql',
    '20261206140700_teacher_recovery_access_token_hook.sql',
  ]) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'))
  }
  await db.query('insert into auth.users values ($1), ($2), ($3)', [teacher, student, outsider])
  await db.query("insert into public.classes values ($1, 'Math'), ($2, 'Science')", [
    classroom,
    otherClass,
  ])
  await db.query(
    `insert into public.memberships values ($1,$3,'teacher','Teacher'),
      ($1,$4,'student','Student'), ($2,$3,'student','Mixed account')`,
    [classroom, otherClass, teacher, student],
  )

  const invoke = async (user, authMethod, amr = [authMethod]) => {
    const claims = {
      sub: user,
      role: 'authenticated',
      user_metadata: { role: 'teacher' }, // User-editable metadata never grants access.
      amr: amr.map((method) => ({ method, timestamp: 1000 })),
    }
    const event = { user_id: user, authentication_method: authMethod, claims }
    const { rows } = await db.query('select public.teacher_recovery_access_token($1) as result', [
      event,
    ])
    return { result: rows[0].result, claims }
  }
  const allowed = async (...args) => {
    const { result, claims } = await invoke(...args)
    assert.deepEqual(result, { claims })
  }
  const denied = async (...args) => {
    const { result } = await invoke(...args)
    assert.equal(result.error.http_code, 403)
    assert.equal(result.claims, undefined)
  }

  for (const role of ['anon', 'authenticated', 'service_role']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(invoke(teacher, 'recovery'), { code: '42501' })
    await db.exec('reset role')
  }
  await db.exec('set role supabase_auth_admin')

  for (const method of ['otp', 'magiclink', 'recovery']) {
    await allowed(teacher, method, [])
    await denied(student, method, [])
    await denied(outsider, method, [])
    await denied(student, 'token_refresh', [method])
  }
  for (const user of [teacher, student, outsider]) {
    await allowed(user, 'password')
    await allowed(user, 'token_refresh', ['password', 'totp'])
  }
  assert.deepEqual((await db.query('select user_id from public.memberships')).rows, [
    { user_id: teacher },
  ])
  await assert.rejects(db.query('select display_name from public.memberships'), { code: '42501' })

  await allowed(teacher, 'token_refresh', ['otp'])
  await db.exec('reset role')
  await db.query("delete from public.memberships where user_id = $1 and role = 'teacher'", [teacher])
  await db.exec('set role supabase_auth_admin')
  await denied(teacher, 'recovery')
  await denied(teacher, 'token_refresh', ['otp'])
  await allowed(teacher, 'password')
})
