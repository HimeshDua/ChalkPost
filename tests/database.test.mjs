import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
const migrations = ['20261205000000_manual_tests.sql', '20261205000100_assignment_attendance.sql'];
const uuid = (number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`;
const [teacher, otherTeacher, student, unassigned, manualEntry, classroom, otherClassroom, otherStudent, lateStudent] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uuid);
const questions = JSON.stringify([{ text: 'What is 2 + 2?' }]);

test('database protects published tests, assignments, and marks', async (context) => {
  const db = new PGlite();
  context.after(() => db.close());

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
  `);
  for (const migration of migrations) {
    await db.exec(await readFile(new URL(migration, migrationDirectory), 'utf8'));
  }
  for (const user of [teacher, otherTeacher, student, unassigned, manualEntry, otherStudent, lateStudent]) {
    await db.query('insert into auth.users values ($1)', [user]);
  }
  await db.query("insert into public.classes values ($1, 'Class One'), ($2, 'Class Two')", [classroom, otherClassroom]);
  await db.query(`
    insert into public.memberships values
      ($1, $3, 'teacher', 'First Teacher'),
      ($2, $4, 'teacher', 'Second Teacher'),
      ($1, $5, 'student', 'Assigned Student'),
      ($1, $6, 'student', 'Unassigned Student'),
      ($1, $7, 'student', 'Teacher Entry Student'),
      ($2, $8, 'student', 'Other Class Student')
  `, [classroom, otherClassroom, teacher, otherTeacher, student, unassigned, manualEntry, otherStudent]);

  const rows = async (sql, parameters) => (await db.query(sql, parameters)).rows;
  const assume = async (user) => {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  };
  const save = async (id, title) => {
    const [row] = await rows('select public.save_test($1, $2, $3, $4, $5, $6) as id',
      [id, classroom, title, 'Math', questions, 10]);
    return row.id;
  };
  const publish = (id, roster, title) => db.query(
    'select public.publish_test($1, $2, $3, $4, $5, $6)', [id, roster, title, 'Math', questions, 10]);
  const submit = (id, marks) => db.query('select public.submit_marks($1, $2)', [id, marks]);
  const approve = (id, marks, submittedAt, studentId = student) => db.query(
    'select public.approve_marks($1, $2, $3, $4)', [id, studentId, marks, submittedAt]);
  const setAbsence = (id, absent, submittedAt, studentId = student) => db.query(
    'select public.set_assignment_absence($1, $2, $3, $4)', [id, studentId, absent, submittedAt]);
  const readTest = (id) => rows('select id, published_at::text from public.tests where id = $1', [id]);
  const readStudentAssignment = (id, studentId = student) => rows(`
    select submitted_marks, approved_marks, submitted_at::text, approved_at::text, absent_at::text
    from public.assignments where test_id = $1 and student_id = $2
  `, [id, studentId]);

  await assume(teacher);
  const id = await save(null, 'Original test');
  await save(id, 'Updated test');

  await context.test('publication rejects stale drafts and invalid rosters without writes', async () => {
    await assert.rejects(publish(id, [student], 'Original test'), { code: '40001' });
    await assert.rejects(publish(id, [student, otherTeacher], 'Updated test'), { code: '22023' });
    await assert.rejects(publish(id, [student, otherStudent], 'Updated test'), { code: '22023' });
    await assert.rejects(publish(id, [student, null], 'Updated test'), { code: '22023' });
    assert.deepEqual(await readTest(id), [{ id, published_at: null }]);
    assert.deepEqual(await rows('select * from public.assignments'), []);

    await publish(id, [student, manualEntry], 'Updated test');
    const published = await readTest(id);
    assert.ok(published[0].published_at);
    await publish(id, [manualEntry, student], 'Updated test');
    assert.deepEqual(await readTest(id), published);
    await assert.rejects(publish(id, [student, manualEntry], 'Original test'), { code: '40001' });
    await assert.rejects(publish(id, [student], 'Updated test'), { code: '22023' });
    await assert.rejects(save(id, 'Changed after publishing'), { code: '22023' });
  });

  await context.test('unassigned students and other classes cannot access the test', async () => {
    await assume(otherTeacher);
    await assert.rejects(approve(id, 3, null), { code: '42501' });
    assert.deepEqual(await readTest(id), []);

    await assume(unassigned);
    assert.deepEqual(await rows('select id from public.classes'), [{ id: classroom }]);
    assert.deepEqual(await rows('select user_id from public.memberships'), [{ user_id: unassigned }]);
    assert.deepEqual(await readTest(id), []);
    assert.deepEqual(await rows('select * from public.assignments'), []);
    await assert.rejects(submit(id, 3), { code: '42501' });
  });

  await context.test('approval checks the submission version and preserves the submission', async () => {
    await assume(student);
    await assert.rejects(db.query('update public.assignments set approved_marks = 3'), { code: '42501' });
    await assert.rejects(submit(id, 11), { code: '22023' });
    await assert.rejects(submit(id, 'NaN'), { code: '22023' });
    await submit(id, 4);
    const [firstSubmission] = await readStudentAssignment(id);
    await submit(id, 4);
    assert.deepEqual(await readStudentAssignment(id), [firstSubmission]);
    await submit(id, 5);
    const [currentSubmission] = await readStudentAssignment(id);
    assert.notEqual(currentSubmission.submitted_at, firstSubmission.submitted_at);

    await assume(teacher);
    await assert.rejects(approve(id, 3, null), { code: '40001' });
    await assert.rejects(approve(id, 3, firstSubmission.submitted_at), { code: '40001' });
    assert.deepEqual(await readStudentAssignment(id), [currentSubmission]);
    await approve(id, 3, currentSubmission.submitted_at);

    const [approved] = await readStudentAssignment(id);
    assert.equal(approved.submitted_marks, '5');
    assert.equal(approved.submitted_at, currentSubmission.submitted_at);
    assert.equal(approved.approved_marks, '3');
    await approve(id, 3, currentSubmission.submitted_at);
    assert.deepEqual(await readStudentAssignment(id), [approved]);

    await approve(id, 0, null, manualEntry);
    const [teacherEntry] = await readStudentAssignment(id, manualEntry);
    assert.equal(teacherEntry.submitted_marks, null);
    assert.equal(teacherEntry.approved_marks, '0');

    await assume(student);
    await assert.rejects(submit(id, 6), { code: '22023' });
    assert.deepEqual(await readStudentAssignment(id), [approved]);
  });

  await assume(teacher);
  const wholeClass = await save(null, 'Whole class test');

  await context.test('whole-class publishing uses current eligible students in the database', async () => {
    await db.exec('reset role');
    await db.query("insert into public.memberships values ($1, $2, 'student', 'Newly Enrolled Student')",
      [classroom, lateStudent]);
    await assume(otherTeacher);
    await assert.rejects(publish(wholeClass, null, 'Whole class test'), { code: '42501' });

    await assume(teacher);
    await publish(wholeClass, null, 'Whole class test');
    const published = await readTest(wholeClass);
    const assignments = await rows('select student_id from public.assignments where test_id = $1 order by student_id',
      [wholeClass]);
    assert.deepEqual(assignments.map(({ student_id }) => student_id), [student, unassigned, manualEntry, lateStudent]);

    await publish(wholeClass, null, 'Whole class test');
    assert.deepEqual(await readTest(wholeClass), published);
    await assert.rejects(publish(wholeClass, [student], 'Whole class test'), { code: '22023' });
    await assert.rejects(publish(id, null, 'Updated test'), { code: '22023' });
  });

  await context.test('attendance is private and neither submits nor approves marks', async () => {
    await db.exec('set role anon');
    await assert.rejects(setAbsence(wholeClass, true, null), { code: '42501' });

    await assume(otherTeacher);
    await assert.rejects(setAbsence(wholeClass, true, null), { code: '42501' });
    assert.deepEqual(await readStudentAssignment(wholeClass), []);

    await assume(student);
    await assert.rejects(setAbsence(wholeClass, true, null), { code: '42501' });
    await submit(wholeClass, 5);
    const [submission] = await readStudentAssignment(wholeClass);

    await assume(teacher);
    await assert.rejects(setAbsence(wholeClass, true, null), { code: '40001' });
    await assert.rejects(setAbsence(wholeClass, true, null, otherStudent), { code: '22023' });
    await setAbsence(wholeClass, true, submission.submitted_at);
    const [absent] = await readStudentAssignment(wholeClass);
    assert.ok(absent.absent_at);
    assert.deepEqual(absent, { ...submission, absent_at: absent.absent_at });
    await setAbsence(wholeClass, true, submission.submitted_at);
    assert.deepEqual(await readStudentAssignment(wholeClass), [absent]);
    await assert.rejects(approve(wholeClass, 0, submission.submitted_at), { code: '22023' });

    await assume(student);
    assert.deepEqual(await readStudentAssignment(wholeClass), [absent]);
    await assert.rejects(submit(wholeClass, 5), { code: '22023' });
    await assert.rejects(submit(wholeClass, 6), { code: '22023' });

    await assume(teacher);
    await assert.rejects(setAbsence(wholeClass, false, null), { code: '40001' });
    await setAbsence(wholeClass, false, submission.submitted_at);
    assert.deepEqual(await readStudentAssignment(wholeClass), [submission]);
    await setAbsence(wholeClass, false, submission.submitted_at);
    await approve(wholeClass, 5, submission.submitted_at);

    const [unrecorded] = await readStudentAssignment(wholeClass, manualEntry);
    await setAbsence(wholeClass, true, null, manualEntry);
    await setAbsence(wholeClass, false, null, manualEntry);
    assert.deepEqual(await readStudentAssignment(wholeClass, manualEntry), [unrecorded]);
    await approve(wholeClass, 0, null, manualEntry);
    const [approvedZero] = await readStudentAssignment(wholeClass, manualEntry);
    assert.equal(approvedZero.approved_marks, '0');
    assert.equal(approvedZero.absent_at, null);
    await assert.rejects(setAbsence(wholeClass, true, null, manualEntry), { code: '22023' });

    await db.exec('reset role');
    await assert.rejects(db.query('update public.assignments set absent_at = now() where test_id = $1 and student_id = $2',
      [wholeClass, manualEntry]), { code: '23514' });
  });
});
