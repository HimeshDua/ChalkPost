import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('database write paths enforce editor and marks rules', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const uuid = (number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`
  const [teacher, student, otherStudent, classroom, group] = [1, 2, 3, 4, 5].map(uuid)
  const apply = async (migration) => db.exec(await readFile(
    new URL(`../supabase/migrations/${migration}.sql`, import.meta.url), 'utf8',
  ))
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const migration of [
    '20261205000000_manual_tests',
    '20261205000100_assignment_attendance',
    '20261205175800_shared_group_results',
    '20261205190000_team_question_points',
    '20261205195028_draft_test_recipients',
    '20261206130000_test_attempt_count',
  ]) await apply(migration)

  await db.query('insert into auth.users values ($1), ($2), ($3)', [teacher, student, otherStudent])
  await db.query("insert into public.classes values ($1, 'Class One')", [classroom])
  await db.query(`insert into public.memberships values
    ($1, $2, 'teacher', 'Teacher'), ($1, $3, 'student', 'Student'), ($1, $4, 'student', 'Other student')`,
  [classroom, teacher, student, otherStudent])

  const assume = async (user) => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  }
  const paper = { title: 'Practice', subject: 'Math', points: '10', questions: [{ text: 'What is 2 + 2?' }] }
  const args = ({ title, subject, questions, points }) => [title, subject, JSON.stringify(questions), points]
  const legacySave = (input) => db.query('select public.save_test(null, $1, $2, $3, $4, $5) as id',
    [classroom, ...args(input)])
  const legacyPublish = (id, input) => db.query('select public.publish_test($1, null, $2, $3, $4, $5)',
    [id, ...args(input)])
  const save = async (input = paper, draft = null) => (await db.query(
    'select public.save_test($1, $2, $3, $4, $5, $6, null, null, null, $7) as draft',
    [draft?.id ?? null, classroom, ...args(input), draft?.revision ?? null],
  )).rows[0].draft
  const publish = ({ id, revision }, input) => db.query(
    'select public.publish_test($1, null, $2, $3, $4, $5, null, $6)', [id, ...args(input), revision],
  )

  await assume(teacher)
  const legacyPaper = { ...paper, subject: 'Legacy subject' }
  const legacyId = (await legacySave(legacyPaper)).rows[0].id
  await legacyPublish(legacyId, legacyPaper)
  await db.exec('reset role')
  await apply('20261206140100_draft_revision')
  await apply('20261206140300_test_write_validation')

  await t.test('validates content through both draft save signatures', async () => {
    await assume(teacher)
    for (const invalid of [
      { title: '\u200b\ufe0f\u0301' },
      { title: 'First\nSecond' },
      { title: '😀'.repeat(81) },
      { subject: 'Other' },
      { points: '0.001' },
      { points: '9.001' },
      { points: '10000.01' },
      { points: 'NaN' },
      { questions: Array.from({ length: 101 }, () => ({ text: 'Question' })) },
      { questions: [{ text: 'x'.repeat(4001) }] },
      { questions: [{ text: 'A\u000bB' }] },
      { questions: [{ text: '\u2060\u0301' }] },
    ]) await assert.rejects(save({ ...paper, ...invalid }), { code: '22023' })
    await assert.rejects(legacySave({ ...paper, subject: 'Other' }), { code: '22023' })
    for (const input of [
      { ...paper, title: '😀'.repeat(80), points: '0.01', questions: [] },
      { ...paper, title: 'رياضيات', points: '10000', questions: [{ text: 'First\nSecond\tline' }] },
    ]) assert.ok((await save(input)).id)
    await legacyPublish(legacyId, legacyPaper)
  })

  await t.test('allows incomplete multiple-choice drafts and publishes only after all options are entered', async () => {
    const incomplete = { ...paper, questions: [{ text: 'Choose one\nA. two\nB.\nC. four\nD. five' }] }
    const draft = await save(incomplete)
    const { id } = draft
    await assert.rejects(publish(draft, incomplete), { code: '22023' })
    assert.equal((await db.query('select published_at from public.tests where id = $1', [id])).rows[0].published_at, null)
    assert.equal((await db.query('select student_id from public.assignments where test_id = $1', [id])).rows.length, 0)

    const complete = { ...paper, questions: [{ text: 'Choose one\nA. two\nB. three\nC. four\nD. five' }] }
    const finished = await save(complete, draft)
    await publish(finished, complete)
    assert.equal((await db.query('select student_id from public.assignments where test_id = $1', [id])).rows.length, 2)
  })

  await t.test('requires cent precision for all marks while preserving legacy tests', async () => {
    await assume(student)
    const submit = (amount) => db.query('select public.submit_marks($1, $2)', [legacyId, amount])
    for (const invalid of ['0.001', '10.01', 'NaN', 'Infinity', '-0.01']) {
      await assert.rejects(submit(invalid), { code: '22023' })
    }
    await submit('0.00')
    const { submitted_at } = (await db.query(
      'select submitted_at::text from public.assignments where test_id = $1 and student_id = $2', [legacyId, student],
    )).rows[0]
    await assume(teacher)
    const approve = (amount) => db.query('select public.approve_marks($1, $2, $3, $4)', [legacyId, student, amount, submitted_at])
    await assert.rejects(approve('9.999'), { code: '22023' })
    await approve('10.00')
  })

  await t.test('group labels use the same readable text rules', async () => {
    const draft = await save()
    await publish(draft, paper)
    const members = [student, otherStudent].map(student_id => ({ student_id, submitted_at: null }))
    const approve = (label) => db.query('select public.approve_group_marks($1, $2, $3, $4, $5, $6, $7)',
      [draft.id, group, label, 'group', 0, JSON.stringify(members), '[]'])
    await assert.rejects(approve('\u200b\u0301'), { code: '22023' })
    await approve('⭐')
  })

  await t.test('summaries count visible marks only and omit questions and recipient IDs', async () => {
    await db.exec('reset role')
    await apply('20261206140400_test_summaries')
    await assume(otherStudent)
    await db.query('select public.submit_marks($1, 0)', [legacyId])
    const summary = async () => (await db.query('select * from public.test_summaries where id = $1', [legacyId])).rows[0]
    const own = await summary()
    assert.equal(own.assignment_count, 1)
    assert.equal(own.pending_count, 1)
    assert.equal(own.reviewed_count, 0)
    assert.equal('questions' in own || 'draft_student_ids' in own, false)
    assert.equal((await db.query('select * from public.test_summaries where published_at is null')).rows.length, 0)
    await assume(teacher)
    const all = await summary()
    assert.equal(all.assignment_count, 2)
    assert.equal(all.pending_count, 1)
    assert.equal(all.reviewed_count, 1)
    await db.exec('reset role; set role anon')
    await assert.rejects(summary(), { code: '42501' })
  })
})
