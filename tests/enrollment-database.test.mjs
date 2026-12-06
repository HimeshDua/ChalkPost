import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('student enrollment is service-only and rechecks class ownership atomically', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  const [teacher, stranger, student, other, classroom] = [1, 2, 3, 4, 5].map(id)
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const file of [
    '20261205000000_manual_tests.sql',
    '20261205000100_assignment_attendance.sql',
    '20261205000200_profiles_and_class_rosters.sql',
    '20261205175824_student_enrollment.sql',
  ]) {
    await db.exec(
      await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'),
    )
  }
  for (const user of [teacher, stranger, student, other])
    await db.query('insert into auth.users values ($1,$2)', [user, `${user}@example.test`])
  await db.query('insert into public.classes values ($1,$2)', [classroom, 'Class A'])
  await db.query("insert into public.memberships values ($1,$2,'teacher','Teacher')", [
    classroom,
    teacher,
  ])
  const enroll = (actor = teacher, user = student, name = '  Aisha Khan  ') =>
    db.query('select public.enroll_new_student($1,$2,$3,$4)', [actor, classroom, user, name])
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(enroll(), { code: '42501' })
    await assert.rejects(
      db.query('select private.enroll_new_student($1,$2,$3,$4)', [
        teacher,
        classroom,
        student,
        'Aisha',
      ]),
      { code: '42501' },
    )
    await db.exec('reset role')
  }
  await db.exec('set role service_role')
  await assert.rejects(enroll(stranger), { code: '42501' })
  await assert.rejects(enroll(teacher, student, ' '), { code: '22023' })
  await enroll()
  await assert.rejects(enroll(), { code: '22023' })
  await assert.rejects(enroll(teacher, teacher), { code: '22023' })
  await db.exec('reset role')
  assert.deepEqual(
    (await db.query('select role,display_name from public.memberships where user_id=$1', [student]))
      .rows,
    [{ role: 'student', display_name: 'Aisha Khan' }],
  )
  assert.deepEqual(
    (
      await db.query('select display_name,avatar_key from public.profiles where user_id=$1', [
        student,
      ])
    ).rows,
    [{ display_name: 'Aisha Khan', avatar_key: 'owl' }],
  )
  await db.query('delete from public.memberships where user_id=$1', [teacher])
  await db.exec('set role service_role')
  await assert.rejects(enroll(teacher, other), { code: '42501' })
})
