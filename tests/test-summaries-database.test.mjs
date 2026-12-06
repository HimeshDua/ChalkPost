import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('test summaries count only authorized assignments and reject writes', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const uuid = number => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`
  const [teacher, student, secondStudent, thirdStudent, outsider, classroom, published, draft] =
    [1, 2, 3, 4, 5, 6, 7, 8].map(uuid)
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `)
  for (const migration of [
    '20261205000000_manual_tests',
    '20261205000100_assignment_attendance',
    '20261205195028_draft_test_recipients',
    '20261206130000_test_attempt_count',
    '20261206100335_test_summary_revision_column',
    '20261206140400_test_summaries',
  ]) await db.exec(await readFile(new URL(`../supabase/migrations/${migration}.sql`, import.meta.url), 'utf8'))

  await db.query('insert into auth.users values ($1), ($2), ($3), ($4), ($5)',
    [teacher, student, secondStudent, thirdStudent, outsider])
  await db.query("insert into public.classes values ($1, 'Class One')", [classroom])
  await db.query(`insert into public.memberships values
    ($1, $2, 'teacher', 'Teacher'), ($1, $3, 'student', 'Student'),
    ($1, $4, 'student', 'Second'), ($1, $5, 'student', 'Third')`,
  [classroom, teacher, student, secondStudent, thirdStudent])
  await db.query(`insert into public.tests
    (id, class_id, title, subject, questions, max_marks, created_by, published_at, draft_student_ids)
    values ($1, $3, 'Published', 'Math', '[]', 10, $4, now(), null),
           ($2, $3, 'Draft', 'Math', '[]', 10, $4, null, $5)`,
  [published, draft, classroom, teacher, [student, secondStudent]])
  await db.query(`insert into public.assignments
    (test_id, student_id, submitted_marks, submitted_at, approved_marks, approved_at, absent_at)
    values ($1, $2, 5, now(), null, null, null),
           ($1, $3, 8, now(), 8, now(), null),
           ($1, $4, null, null, null, null, now())`,
  [published, student, secondStudent, thirdStudent])
  const assume = async user => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  }
  const summaries = async () => (await db.query(`select id, revision, recipient_count,
    pending_count, assignment_count, reviewed_count from public.test_summaries order by id`)).rows

  await assume(teacher)
  const legacyArgs = [draft, classroom, 'Draft', 'Math', '[]', 10, [student, secondStudent], [student, secondStudent], null]
  assert.equal((await db.query('select public.save_test($1,$2,$3,$4,$5,$6,$7,$8,$9) as id', legacyArgs)).rows[0].id, draft)
  assert.deepEqual(await summaries(), [
    { id: published, revision: 1, recipient_count: null, pending_count: 1, assignment_count: 3, reviewed_count: 2 },
    { id: draft, revision: 1, recipient_count: 2, pending_count: 0, assignment_count: 0, reviewed_count: 0 },
  ])
  assert.deepEqual((await db.query(`select privilege_type from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'test_summaries'
      and grantee in ('PUBLIC', 'anon', 'authenticated') order by privilege_type`)).rows,
  [{ privilege_type: 'SELECT' }])
  await assert.rejects(db.query("update public.test_summaries set title = 'Changed'"), { code: '55000' })
  await assume(student)
  assert.deepEqual(await summaries(), [
    { id: published, revision: 1, recipient_count: null, pending_count: 1, assignment_count: 1, reviewed_count: 0 },
  ])
  await assume(secondStudent)
  assert.deepEqual(await summaries(), [
    { id: published, revision: 1, recipient_count: null, pending_count: 0, assignment_count: 1, reviewed_count: 1 },
  ])
  await assume(outsider)
  assert.deepEqual(await summaries(), [])
  await db.exec('set role anon')
  await assert.rejects(summaries(), { code: '42501' })
})
