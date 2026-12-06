import assert from 'node:assert/strict';
import { avatarKeys } from '../src/domain/avatar.ts';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
const uuid = (number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`;
const [teacher, otherTeacher, student, otherStudent, mixed, newStudent, classroom, otherClassroom, unmanagedAccount] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uuid);

test('profile and roster database permissions', async (context) => {
  const db = new PGlite();
  context.after(() => db.close());
  const rows = async (sql, parameters) => (await db.query(sql, parameters)).rows;
  const migration = async (filename) => db.exec(await readFile(new URL(filename, migrationDirectory), 'utf8'));
  const assume = async (user) => {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  };
  const profileRows = () => rows('select * from public.profiles order by user_id');
  const updateProfile = (name, avatar) => db.query('select public.update_my_profile($1, $2)', [name, avatar]);
  const rename = (classId, user, name) => db.query('select public.rename_class_student($1, $2, $3)', [classId, user, name]);
  const logins = (classId) => rows('select * from public.list_class_student_logins($1) order by student_id', [classId]);
  const canManage = async (classId, user) => {
    const [row] = await rows('select public.can_manage_class_student($1, $2) as allowed', [classId, user]);
    return row.allowed;
  };
  const canResetPassword = async (classId, user) => {
    const [row] = await rows('select public.can_reset_class_student_password($1, $2) as allowed', [classId, user]);
    return row.allowed;
  };

  await db.exec(`
    create role anon;
    create role authenticated;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email varchar(255), encrypted_password varchar(255));
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, supabase_auth_admin;
    grant select (id, email, encrypted_password), update (email, encrypted_password)
      on auth.users to supabase_auth_admin;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  await migration('20261205000000_manual_tests.sql');
  await migration('20261205000100_assignment_attendance.sql');
  for (const [user, email] of [
    [teacher, 'teacher@example.test'],
    [otherTeacher, 'other-teacher@example.test'],
    [student, 'student@example.test'],
    [otherStudent, 'other-student@example.test'],
    [mixed, 'mixed@example.test'],
    [newStudent, null],
    [unmanagedAccount, 'unmanaged@example.test'],
  ]) {
    await db.query("insert into auth.users values ($1, $2, 'fixture-only')", [user, email]);
  }
  await db.query("insert into public.classes values ($1, 'Class One'), ($2, 'Class Two')", [classroom, otherClassroom]);
  await db.query(`
    insert into public.memberships values
      ($1, $3, 'teacher', 'Teacher'),
      ($2, $4, 'teacher', 'Other Teacher'),
      ($1, $5, 'student', 'Original name'),
      ($2, $6, 'student', 'Other Student'),
      ($1, $7, 'student', 'Mixed Student'),
      ($2, $7, 'teacher', 'Mixed Teacher')
  `, [classroom, otherClassroom, teacher, otherTeacher, student, otherStudent, mixed]);
  await migration('20261205000200_profiles_and_class_rosters.sql');
  await migration('20261206120000_profile_pictures.sql');
  await migration('20261206140500_student_login_lookup.sql');

  await context.test('backfills existing memberships and provisions a later user once', async () => {
    assert.deepEqual((await profileRows()).map(({ display_name, avatar_key }) => [display_name, avatar_key]), [
      ['Teacher', 'owl'], ['Other Teacher', 'owl'], ['Original name', 'owl'], ['Other Student', 'owl'], ['Mixed Teacher', 'owl'],
    ]);
    await assume(newStudent);
    assert.deepEqual(await profileRows(), []);
    await assert.rejects(updateProfile('Not enrolled', 'fox'), { code: '42501' });

    await db.exec('reset role');
    await db.query("insert into public.memberships values ($1, $2, 'student', 'Enrolled name')", [classroom, newStudent]);
    await assume(newStudent);
    await updateProfile('  Chosen name  ', 'axolotl');
    await db.exec('reset role');
    await db.query("insert into public.memberships values ($1, $2, 'student', 'Other enrollment')", [otherClassroom, newStudent]);
    await assume(newStudent);
    assert.deepEqual(await profileRows(), [{ user_id: newStudent, display_name: 'Chosen name', avatar_key: 'axolotl' }]);
  });

  await context.test('profiles are own-read or teacher-read and only the RPC can change them', async () => {
    await assume(student);
    assert.deepEqual((await profileRows()).map(({ user_id }) => user_id), [student]);
    await assert.rejects(db.query("update public.profiles set display_name = 'Direct update'"), { code: '42501' });
    await assert.rejects(updateProfile('New name', 'invalid'), { code: '22023' });
    await assert.rejects(updateProfile('  ', 'cat'), { code: '22023' });
    for (const key of avatarKeys) {
      await updateProfile(null, key);
      assert.equal((await profileRows())[0].avatar_key, key);
    }
    await updateProfile('Preferred name', 'cat');

    await assume(teacher);
    assert.deepEqual((await profileRows()).map(({ user_id }) => user_id), [teacher, student, mixed, newStudent]);
    await updateProfile('Preferred teacher name', 'frog');
    await rename(classroom, student, '  Roster name  ');
    await assume(student);
    await updateProfile(null, 'panda');
    await updateProfile(null, null);
    assert.deepEqual(await profileRows(), [{ user_id: student, display_name: 'Roster name', avatar_key: 'panda' }]);
    await updateProfile('Roster name', null);
    await assume(teacher);
    assert.deepEqual((await profileRows()).filter(({ user_id }) => user_id === teacher || user_id === student), [
      { user_id: teacher, display_name: 'Preferred teacher name', avatar_key: 'frog' },
      { user_id: student, display_name: 'Roster name', avatar_key: 'panda' },
    ]);
    await assert.rejects(rename(classroom, otherStudent, 'Attempt'), { code: '42501' });
    await assert.rejects(rename(classroom, mixed, 'Attempt'), { code: '42501' });
    await assert.rejects(rename(otherClassroom, otherStudent, 'Attempt'), { code: '42501' });
  });

  await context.test('only the class teacher sees roster usernames and mixed targets are protected', async () => {
    await assume(teacher);
    assert.deepEqual(await logins(classroom), [
      { student_id: student, username: 'student@example.test', can_manage: true, can_reset_password: true },
      { student_id: mixed, username: 'mixed@example.test', can_manage: false, can_reset_password: false },
      { student_id: newStudent, username: null, can_manage: true, can_reset_password: false },
    ]);
    await assert.rejects(logins(otherClassroom), { code: '42501' });
    await assert.rejects(rows('select email, encrypted_password from auth.users'), { code: '42501' });
    assert.equal(await canManage(classroom, student), true);
    assert.equal(await canManage(classroom, mixed), false);
    assert.equal(await canManage(classroom, otherStudent), false);
    assert.equal(await canManage(otherClassroom, otherStudent), false);

    await assume(mixed);
    assert.equal(await canManage(otherClassroom, otherStudent), true);
    assert.equal(await canManage(classroom, student), false);
    await assert.rejects(logins(classroom), { code: '42501' });

    await assume(student);
    await assert.rejects(logins(classroom), { code: '42501' });
    await assert.rejects(rename(classroom, student, 'Attempt'), { code: '42501' });
    assert.equal(await canManage(classroom, student), false);

    await assume(teacher);
    await db.exec('set role anon');
    await assert.rejects(logins(classroom), { code: '42501' });
    await assert.rejects(canManage(classroom, student), { code: '42501' });
    await assert.rejects(canResetPassword(classroom, student), { code: '42501' });
    await assert.rejects(profileRows(), { code: '42501' });
  });

  await context.test('student contact returns only the requested class member and enforces teacher access', async () => {
    const contact = user => rows('select * from public.list_class_student_logins($1, $2)', [classroom, user]);
    await assume(teacher);
    const roster = await logins(classroom);
    for (const login of roster) {
      assert.deepEqual(await contact(login.student_id), [login]);
    }
    assert.deepEqual(await contact(otherStudent), []);
    assert.deepEqual(await contact(teacher), []);
    assert.deepEqual(await contact(null), []);
    await assume(otherTeacher);
    await assert.rejects(contact(student), { code: '42501' });
    await assume(student);
    await assert.rejects(contact(student), { code: '42501' });
    await db.exec('set role anon');
    await assert.rejects(contact(student), { code: '42501' });
  });

  await context.test('password reset requires teaching every class the target attends', async () => {
    await assume(teacher);
    assert.equal(await canManage(classroom, newStudent), true);
    assert.equal(await canResetPassword(classroom, newStudent), false);
    assert.equal(await canResetPassword(classroom, mixed), false);
    assert.equal(await canResetPassword(classroom, student), true);
    await assume(otherTeacher);
    assert.equal(await canManage(otherClassroom, newStudent), true);
    assert.equal(await canResetPassword(otherClassroom, newStudent), false);

    await db.exec('reset role');
    await db.query("insert into public.memberships values ($1, $2, 'teacher', 'Second Class Teacher')", [classroom, otherTeacher]);
    await assume(otherTeacher);
    assert.equal(await canResetPassword(classroom, newStudent), true);
    assert.equal(await canResetPassword(otherClassroom, newStudent), true);
    assert.equal(await canResetPassword(classroom, mixed), false);
    assert.equal((await logins(classroom)).find(({ student_id }) => student_id === newStudent).can_reset_password, true);
  });

  await context.test('Auth keeps profile login emails fixed while allowing other account updates', async () => {
    await db.exec('set role supabase_auth_admin');
    await assert.rejects(db.query("update auth.users set email = 'changed@example.test' where id = $1", [student]),
      { code: '42501', message: 'The login email for this account cannot be changed.' });
    await db.query("update auth.users set email = 'student@example.test', encrypted_password = 'changed-fixture' where id = $1",
      [student]);
    await db.query("update auth.users set encrypted_password = 'updated-fixture' where id = $1", [student]);
    await db.query("update auth.users set email = 'unmanaged-updated@example.test' where id = $1", [unmanagedAccount]);
    assert.deepEqual(await rows('select id, email, encrypted_password from auth.users where id in ($1, $2) order by id',
      [student, unmanagedAccount]), [
      { id: student, email: 'student@example.test', encrypted_password: 'updated-fixture' },
      { id: unmanagedAccount, email: 'unmanaged-updated@example.test', encrypted_password: 'fixture-only' },
    ]);
  });
});
