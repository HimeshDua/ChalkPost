import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('answer keys persist privately and bind to assigned questions', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const uuid = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  const [teacher, colleague, student, outsider, mixed, classroom, otherClass, paper, draft] = Array.from({ length: 9 }, (_, i) => uuid(i + 1))
  const questions = ['What is 2 + 2?', 'Choose one\nA. One\nB. Two']
  const migrate = async filename => db.exec(await readFile(new URL('../supabase/migrations/' + filename, import.meta.url), 'utf8'))
  const assume = async user => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ''])
  }
  const read = (id = paper, list = questions, schema = 'public') => db.query(
    `select * from ${schema}.read_teacher_answer_key($1, $2)`, [id, list]).then(r => r.rows)
  const write = (answers = ['Four'], source = 'openai', list = questions, id = paper, schema = 'public', expected = []) => db.query(
    `select ${schema}.write_teacher_answer_key($1, $2, $3, $4, $5)`, [id, list, answers, source, expected])

  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema private;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    alter default privileges in schema private grant all on tables to anon, authenticated;
  `)
  await migrate('20261205000000_manual_tests.sql')
  await migrate('20261206140600_teacher_answer_keys.sql')
  for (const user of [teacher, colleague, student, outsider, mixed]) await db.query('insert into auth.users values ($1)', [user])
  await db.query("insert into public.classes values ($1, 'First'), ($2, 'Other')", [classroom, otherClass])
  await db.query(`insert into public.memberships values
    ($1, $3, 'teacher', 'Teacher'), ($1, $4, 'teacher', 'Colleague'),
    ($1, $5, 'student', 'Student'), ($1, $6, 'student', 'Mixed student'),
    ($2, $6, 'teacher', 'Mixed teacher')`, [classroom, otherClass, teacher, colleague, student, mixed])
  for (const [id, published] of [[paper, true], [draft, false]]) await db.query(`
    insert into public.tests(id, class_id, title, subject, questions, max_marks, created_by, published_at)
    values ($1, $2, 'Paper', 'Math', $3, 10, $4, case when $5 then now() else null end)`,
  [id, classroom, JSON.stringify(questions.map(text => ({ text }))), teacher, published])
  await db.query('insert into public.assignments(test_id, student_id) values ($1, $2)', [paper, student])

  await t.test('saves partial and complete keys durably for each teacher', async () => {
    await assume(teacher)
    assert.deepEqual(await read(), [])
    await write()
    assert.deepEqual(await read(), [{ answers: ['Four'], provider: 'openai' }])
    await write(['Four', 'B. Two'], 'openai', questions, paper, 'public', ['Four'])
    await assume(colleague)
    assert.deepEqual(await read(), [])
    await write(['4', 'Two'], 'groq')
    assert.deepEqual(await read(), [{ answers: ['4', 'Two'], provider: 'groq' }])
    await assume(teacher)
    assert.deepEqual(await read(), [{ answers: ['Four', 'B. Two'], provider: 'openai' }])
  })

  await t.test('questions bind in order, spacing and option text', async () => {
    for (const changed of [[...questions].reverse(), ['What is 2 + 2? ', questions[1]], [questions[0]], [questions[0], questions[1] + '\nC. Three'], null]) {
      assert.deepEqual(await read(paper, changed), [])
      await assert.rejects(write(['Four'], 'openai', changed), { code: '40001' })
    }
    await db.exec('reset role')
    await db.query("update public.tests set questions = '[{\"text\":\"Changed\"}]' where id = $1", [paper])
    await assume(teacher)
    assert.deepEqual(await read(), [])
    await assert.rejects(write(), { code: '40001' })
    await db.exec('reset role')
    await db.query('update public.tests set questions = $2 where id = $1', [paper, JSON.stringify(questions.map(text => ({ text })))])
    await assume(teacher)
  })

  await t.test('late partial writes cannot replace complete keys, while full rechecks can', async () => {
    await assert.rejects(write(['Late partial'], 'groq'), { code: '40001' })
    assert.deepEqual(await read(), [{ answers: ['Four', 'B. Two'], provider: 'openai' }])
    await write(['Four again', 'Two again'], 'gemini', questions, paper, 'public', ['Four', 'B. Two'])
    assert.deepEqual(await read(), [{ answers: ['Four again', 'Two again'], provider: 'gemini' }])
    await assert.rejects(write(['Stale full', 'Stale answer'], 'groq', questions, paper, 'public', ['Four', 'B. Two']), { code: '40001' })
    await assert.rejects(write(['New full', 'Other answer']), { code: '40001' })
    await assert.rejects(write(['Short'], 'gemini', questions, paper, 'public', ['Four again', 'Two again']), { code: '40001' })
    await write(['Four', 'B. Two'], 'openai', questions, paper, 'public', ['Four again', 'Two again'])
  })

  await t.test('rejects malformed writes atomically', async () => {
    for (const answers of [null, [], ['a', 'b', 'c'], [''], [' '], ['\n\t'], [null], ['x'.repeat(4001)]]) {
      await assert.rejects(write(answers), { code: '22023' })
    }
    for (const source of [null, '', 'invalid']) await assert.rejects(write(['valid'], source), { code: '22023' })
    await assert.rejects(db.query("select public.write_teacher_answer_key($1, $2, array[['a', 'b']], 'openai', '{}')", [paper, questions]), { code: '22023' })
    assert.deepEqual(await read(), [{ answers: ['Four', 'B. Two'], provider: 'openai' }])
  })

  await t.test('students, teachers of other classes, outsiders and signed-out callers cannot access either RPC', async () => {
    for (const user of [student, mixed, outsider, null]) {
      await assume(user)
      for (const schema of ['public', 'private']) {
        await assert.rejects(read(paper, questions, schema), { code: '42501' })
        await assert.rejects(write(['Forged'], 'openai', questions, paper, schema), { code: '42501' })
      }
    }
    await assume(teacher)
    for (const id of [draft, uuid(999), null]) {
      await assert.rejects(read(id), { code: '42501' })
      await assert.rejects(write(['Four'], 'openai', questions, id), { code: '42501' })
    }
    await db.exec('set role anon')
    await assert.rejects(read(), { code: '42501' })
    await assert.rejects(write(), { code: '42501' })
  })

  await t.test('direct table access remains blocked and removed membership revokes saved-key access', async () => {
    for (const user of [teacher, colleague, student]) {
      await assume(user)
      await assert.rejects(db.query('select * from private.teacher_answer_keys'), { code: '42501' })
      await assert.rejects(db.query('delete from private.teacher_answer_keys'), { code: '42501' })
      await assert.rejects(db.query("update private.teacher_answer_keys set provider = 'grok'"), { code: '42501' })
    }
    await db.exec('reset role')
    await db.query('delete from public.memberships where class_id = $1 and user_id = $2', [classroom, teacher])
    await assume(teacher)
    await assert.rejects(read(), { code: '42501' })
    await assert.rejects(write(), { code: '42501' })
    const security = (await db.query(`select
      has_table_privilege('authenticated', 'private.teacher_answer_keys', 'SELECT') as table_read,
      has_table_privilege('authenticated', 'private.teacher_answer_keys', 'INSERT') as table_insert,
      has_function_privilege('anon', 'public.read_teacher_answer_key(uuid,text[])', 'EXECUTE') as anon_read,
      has_function_privilege('anon', 'private.write_teacher_answer_key(uuid,text[],text[],text,text[])', 'EXECUTE') as anon_write,
      (select relrowsecurity from pg_class where oid = 'private.teacher_answer_keys'::regclass) as rls`)).rows[0]
    assert.deepEqual(security, { table_read: false, table_insert: false, anon_read: false, anon_write: false, rls: true })
  })
})
