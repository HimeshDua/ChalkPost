import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('tests published before recipient persistence can still retry publication', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const teacher = '00000000-0000-0000-0000-000000000001'
  const student = '00000000-0000-0000-0000-000000000002'
  const classroom = '00000000-0000-0000-0000-000000000003'
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const file of ['20261205000000_manual_tests.sql', '20261205000100_assignment_attendance.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'))
  }
  await db.query('insert into auth.users values ($1), ($2)', [teacher, student])
  await db.query("insert into public.classes values ($1, 'Class One')", [classroom])
  await db.query("insert into public.memberships values ($1, $2, 'teacher', 'Teacher'), ($1, $3, 'student', 'Student')",
    [classroom, teacher, student])
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [teacher])
  const questions = JSON.stringify([{ text: 'Question' }])
  const { rows: [{ id }] } = await db.query('select public.save_test(null, $1, $2, $3, $4, $5) as id',
    [classroom, 'Legacy published test', 'Math', questions, 10])
  const publish = () => db.query('select public.publish_test($1, $2, $3, $4, $5, $6)',
    [id, [student], 'Legacy published test', 'Math', questions, 10])
  await publish()
  const before = (await db.query('select published_at::text from public.tests where id = $1', [id])).rows
  await db.exec('reset role')
  await db.exec(await readFile(new URL('../supabase/migrations/20261205195028_draft_test_recipients.sql', import.meta.url), 'utf8'))
  await db.exec('set role authenticated')
  await publish()
  assert.deepEqual((await db.query('select published_at::text from public.tests where id = $1', [id])).rows, before)
  assert.deepEqual((await db.query('select draft_student_ids from public.tests where id = $1', [id])).rows, [{ draft_student_ids: null }])
})

test('draft recipients persist privately and publication uses the saved selection', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  const [teacher, otherTeacher, student, secondStudent, outsider, classroom, otherClassroom, lateStudent] =
    [1, 2, 3, 4, 5, 6, 7, 8].map(uuid)
  const questions = JSON.stringify([{ text: 'What is 2 + 2?' }])

  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `)
  for (const file of [
    '20261205000000_manual_tests.sql',
    '20261205000100_assignment_attendance.sql',
    '20261205195028_draft_test_recipients.sql',
  ]) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'))
  }
  for (const user of [teacher, otherTeacher, student, secondStudent, outsider, lateStudent]) {
    await db.query('insert into auth.users values ($1)', [user])
  }
  await db.query("insert into public.classes values ($1, 'Class One'), ($2, 'Class Two')", [classroom, otherClassroom])
  await db.query(`
    insert into public.memberships values
      ($1, $3, 'teacher', 'Teacher'),
      ($2, $4, 'teacher', 'Other Teacher'),
      ($1, $5, 'student', 'Student'),
      ($1, $6, 'student', 'Second Student'),
      ($2, $7, 'student', 'Outsider')
  `, [classroom, otherClassroom, teacher, otherTeacher, student, secondStudent, outsider])

  const rows = async (sql, params) => (await db.query(sql, params)).rows
  const assume = async (user) => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  }
  const save = async (id, recipients, title = 'Draft', expected = null) => (await rows(
    'select public.save_test($1, $2, $3, $4, $5, $6, $7, $8) as id',
    [id, classroom, title, 'Math', questions, 10, recipients, expected],
  ))[0].id
  const legacySave = async (id, title = 'Legacy draft') => (await rows(
    'select public.save_test($1, $2, $3, $4, $5, $6) as id',
    [id, classroom, title, 'Math', questions, 10],
  ))[0].id
  const publish = (id, recipients, title = 'Draft') => db.query(
    'select public.publish_test($1, $2, $3, $4, $5, $6)',
    [id, recipients, title, 'Math', questions, 10],
  )
  const readDraft = (id) => rows(
    'select title, draft_student_ids, published_at::text from public.tests where id = $1', [id],
  )
  const assignments = (id) => rows(
    'select student_id from public.assignments where test_id = $1 order by student_id', [id],
  )

  await t.test('saves distinct selected recipients and keeps drafts invisible to students', async () => {
    await assume(teacher)
    const id = await save(null, [secondStudent, student, secondStudent])
    assert.deepEqual(await readDraft(id), [{ title: 'Draft', draft_student_ids: [student, secondStudent], published_at: null }])
    assert.deepEqual(await assignments(id), [])
    await assume(student)
    assert.deepEqual(await readDraft(id), [])
    await assert.rejects(save(id, [student]), { code: '42501' })
    await assume(otherTeacher)
    assert.deepEqual(await readDraft(id), [])
    await assert.rejects(save(id, [student]), { code: '42501' })
    await assert.rejects(publish(id, [student, secondStudent]), { code: '42501' })
  })

  await t.test('rejects invalid members without changing a saved draft', async () => {
    await assume(teacher)
    const id = await save(null, [student])
    for (const invalid of [[teacher], [otherTeacher], [outsider], [student, null]]) {
      await assert.rejects(save(id, invalid, 'Wrong update', [student]), { code: '22023' })
      await assert.rejects(save(null, invalid), { code: '22023' })
    }
    assert.deepEqual(await readDraft(id), [{ title: 'Draft', draft_student_ids: [student], published_at: null }])
    await assert.rejects(db.query('update public.tests set draft_student_ids = null where id = $1', [id]), { code: '42501' })
  })

  await t.test('empty selections remain selected drafts and cannot publish', async () => {
    await assume(teacher)
    const id = await save(null, [])
    assert.deepEqual((await readDraft(id))[0].draft_student_ids, [])
    await assert.rejects(publish(id, []), { code: '22023' })
    await assert.rejects(publish(id, null), { code: '40001' })
    await assert.rejects(legacySave(id), { code: '40001' })
    assert.deepEqual(await assignments(id), [])
  })

  await t.test('stale selections and mode changes cannot publish', async () => {
    await assume(teacher)
    const id = await save(null, [student])
    await save(id, [secondStudent], 'Draft', [student])
    await assert.rejects(publish(id, [student]), { code: '40001' })
    await assert.rejects(publish(id, null), { code: '40001' })
    await assert.rejects(publish(id, [secondStudent], 'Old title'), { code: '40001' })
    await assert.rejects(legacySave(id), { code: '40001' })
    assert.deepEqual(await assignments(id), [])
    await save(id, null, 'Draft', [secondStudent])
    await assert.rejects(publish(id, [secondStudent]), { code: '40001' })
    assert.equal((await readDraft(id))[0].draft_student_ids, null)
  })

  await t.test('stale editors cannot overwrite saved recipients or switch their mode', async () => {
    await assume(teacher)
    const id = await save(null, null)
    await save(id, [student])
    await assert.rejects(save(id, [secondStudent]), { code: '40001' })
    await assert.rejects(save(id, null), { code: '40001' })
    assert.deepEqual((await readDraft(id))[0].draft_student_ids, [student])
    await save(id, [student, secondStudent], 'Draft', [student])
    await save(id, [], 'Draft', [secondStudent, student, student])
    await assert.rejects(save(id, null, 'Draft', [student, secondStudent]), { code: '40001' })
    await assert.rejects(save(id, [student]), { code: '40001' })
    await save(id, null, 'Draft', [])
    await assert.rejects(save(id, [student], 'Draft', []), { code: '40001' })
    assert.equal((await readDraft(id))[0].draft_student_ids, null)
  })

  await t.test('publication clears private IDs atomically and remains retryable', async () => {
    await assume(teacher)
    const id = await save(null, [secondStudent, student])
    await publish(id, [student, secondStudent, student])
    const published = await readDraft(id)
    assert.equal(published[0].draft_student_ids, null)
    assert.ok(published[0].published_at)
    assert.deepEqual(await assignments(id), [{ student_id: student }, { student_id: secondStudent }])
    await publish(id, [secondStudent, student])
    assert.deepEqual(await readDraft(id), published)
    await assert.rejects(publish(id, [student]), { code: '22023' })
    await assert.rejects(save(id, [student]), { code: '22023' })
    await assume(student)
    assert.deepEqual(await readDraft(id), published)
    assert.deepEqual(await assignments(id), [{ student_id: student }])
    await db.exec('reset role')
    await assert.rejects(db.query('update public.tests set draft_student_ids = $2 where id = $1', [id, [student]]), { code: '23514' })
  })

  await t.test('membership changes invalidate saved selections without partial publication', async () => {
    await assume(teacher)
    const id = await save(null, [student, secondStudent])
    await db.exec('reset role')
    await db.query("update public.memberships set role = 'teacher' where class_id = $1 and user_id = $2", [classroom, secondStudent])
    await assume(teacher)
    await assert.rejects(publish(id, [student, secondStudent]), { code: '22023' })
    assert.deepEqual(await assignments(id), [])
    assert.deepEqual((await readDraft(id))[0].draft_student_ids, [student, secondStudent])
    assert.equal((await readDraft(id))[0].published_at, null)
    await db.exec('reset role')
    await db.query("update public.memberships set role = 'student' where class_id = $1 and user_id = $2", [classroom, secondStudent])
  })

  await t.test('legacy whole-class drafts include current members at publication', async () => {
    await assume(teacher)
    const id = await legacySave(null)
    await legacySave(id)
    await db.exec('reset role')
    await db.query("insert into public.memberships values ($1, $2, 'student', 'Late Student')", [classroom, lateStudent])
    await assume(teacher)
    await publish(id, null, 'Legacy draft')
    await publish(id, null, 'Legacy draft')
    assert.deepEqual(await assignments(id), [student, secondStudent, lateStudent].map((student_id) => ({ student_id })))
  })

  await t.test('anonymous callers cannot invoke either new save entry point', async () => {
    await db.exec('set role anon')
    await assert.rejects(save(null, [student]), { code: '42501' })
    await assert.rejects(db.query('select private.save_test($1, $2, $3, $4, $5, $6, $7, $8)',
      [null, classroom, 'Draft', 'Math', questions, 10, [student], null]), { code: '42501' })
  })

  await t.test('revision checks protect content, recovery, legacy writes and publication retries', async () => {
    await assume(teacher)
    const id = await legacySave(null)
    await db.exec('reset role')
    for (const file of ['20261206130000_test_attempt_count.sql', '20261206100335_test_summary_revision_column.sql', '20261206140100_draft_revision.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'))
    }
    await assume(teacher)
    const edit = async (id, revision, title = 'Updated') => (await rows(
      'select public.save_test($1, $2, $3, $4, $5, 10, null, null, 1, $6) as saved',
      [id, classroom, title, 'Math', questions, revision],
    ))[0].saved
    const assign = revision => db.query(
      'select public.publish_test($1, null, $2, $3, $4, 10, 1, $5)',
      [id, 'Updated', 'Math', questions, revision],
    )
    assert.equal((await edit(null, null)).revision, 1)
    assert.ok(await legacySave(null))
    assert.deepEqual(await edit(id, 1), { id, revision: 2 })
    await assert.rejects(edit(id, 1, 'Stale title'), { code: '40001' })
    await assert.rejects(edit(id, null), { code: '40001' })
    await assert.rejects(legacySave(id), { code: '40001' })
    await assert.rejects(save(id, null), { code: '40001' })
    await assert.rejects(db.query(
      'select public.save_test($1, $2, $3, $4, $5, 10, null, null, 1)',
      [id, classroom, 'Legacy overwrite', 'Math', questions],
    ), { code: '40001' })
    assert.equal((await readDraft(id))[0].title, 'Updated')
    await assume(otherTeacher)
    await assert.rejects(edit(id, 2), { code: '42501' })
    await assume(teacher)
    assert.deepEqual(await edit(id, 2), { id, revision: 3 })
    await assert.rejects(assign(2), { code: '40001' })
    assert.deepEqual(await assignments(id), [])
    await assign(3)
    await assign(3)
    assert.ok((await readDraft(id))[0].published_at)
    await db.exec('set role anon')
    await assert.rejects(edit(null, null), { code: '42501' })
  })
})
