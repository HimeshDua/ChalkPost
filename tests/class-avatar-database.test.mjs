import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
const uuid = (number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`;
const [teacher, otherTeacher, student, outsider, mixed, classroom, otherClassroom] = [1, 2, 3, 4, 5, 6, 7].map(uuid);

test('class emblem persistence enforces class membership and allowed choices', async (context) => {
  const db = new PGlite();
  context.after(() => db.close());
  const rows = async (sql, parameters) => (await db.query(sql, parameters)).rows;
  const migrate = async (name) => db.exec(await readFile(new URL(name, migrationDirectory), 'utf8'));
  const assume = async (user) => {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  };
  const setAvatar = (classId, key) => db.query('select public.set_class_avatar($1, $2)', [classId, key]);
  const readClasses = () => rows('select id, name, avatar_key from public.classes order by id');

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
  await migrate('20261205000000_manual_tests.sql');
  for (const user of [teacher, otherTeacher, student, outsider, mixed]) {
    await db.query('insert into auth.users values ($1)', [user]);
  }
  await db.query("insert into public.classes values ($1, 'Class One'), ($2, 'Class Two')", [classroom, otherClassroom]);
  await db.query(`
    insert into public.memberships values
      ($1, $3, 'teacher', 'Teacher'), ($2, $4, 'teacher', 'Other Teacher'),
      ($1, $5, 'student', 'Student'), ($1, $6, 'student', 'Mixed Student'),
      ($2, $6, 'teacher', 'Mixed Teacher')
  `, [classroom, otherClassroom, teacher, otherTeacher, student, mixed]);
  await migrate('20261206093013_class_emblems.sql');

  await context.test('migration preserves classes and leaves existing and new emblems unset', async () => {
    assert.deepEqual(await readClasses(), [
      { id: classroom, name: 'Class One', avatar_key: null },
      { id: otherClassroom, name: 'Class Two', avatar_key: null },
    ]);
    const [newClass] = await rows("insert into public.classes (name) values ('New class') returning avatar_key");
    assert.equal(newClass.avatar_key, null);
    await assert.rejects(db.query("update public.classes set avatar_key = 'invalid' where id = $1", [classroom]), {
      code: '23514', constraint: 'classes_avatar_key_check',
    });
  });

  await context.test('teacher persists every allowed key and can reset to the default', async () => {
    await assume(teacher);
    for (const key of ['summit', 'orbit', 'beacon', 'compass', 'oak', 'wave']) {
      await setAvatar(classroom, key);
      assert.deepEqual(await readClasses(), [{ id: classroom, name: 'Class One', avatar_key: key }]);
    }
    await setAvatar(classroom, null);
    assert.equal((await readClasses())[0].avatar_key, null);
    await setAvatar(classroom, 'oak');
    for (const key of ['invalid', '', 'SUMMIT', ' summit ', 'owl']) {
      await assert.rejects(setAvatar(classroom, key), { code: '22023' });
      assert.equal((await readClasses())[0].avatar_key, 'oak');
    }
  });

  await context.test('students can read the choice but cannot update through either function', async () => {
    await assume(student);
    assert.deepEqual(await readClasses(), [{ id: classroom, name: 'Class One', avatar_key: 'oak' }]);
    await assert.rejects(setAvatar(classroom, 'wave'), { code: '42501' });
    await assert.rejects(setAvatar(classroom, null), { code: '42501' });
    await assert.rejects(db.query('select private.set_class_avatar($1, $2)', [classroom, 'wave']), { code: '42501' });
  });

  await context.test('other teachers, outsiders, missing classes and unauthenticated calls are rejected', async () => {
    for (const user of [otherTeacher, outsider, null]) {
      await assume(user);
      await assert.rejects(setAvatar(classroom, 'wave'), { code: '42501' });
      assert.deepEqual(await rows('select id from public.classes where id = $1', [classroom]), []);
    }
    await assume(teacher);
    await assert.rejects(setAvatar(otherClassroom, 'wave'), { code: '42501' });
    await assert.rejects(setAvatar(uuid(999), 'wave'), { code: '42501' });
    await assert.rejects(setAvatar(null, 'wave'), { code: '42501' });
    await db.exec('set role anon');
    await assert.rejects(setAvatar(classroom, 'wave'), { code: '42501' });
  });

  await context.test('a teacher in another class still cannot modify a class where they are a student', async () => {
    await assume(mixed);
    await setAvatar(otherClassroom, 'beacon');
    await assert.rejects(setAvatar(classroom, 'beacon'), { code: '42501' });
    assert.deepEqual(await readClasses(), [
      { id: classroom, name: 'Class One', avatar_key: 'oak' },
      { id: otherClassroom, name: 'Class Two', avatar_key: 'beacon' },
    ]);
  });

  await context.test('no table permissions are widened and functions have explicit grants and search paths', async () => {
    await assume(teacher);
    await assert.rejects(db.query("update public.classes set avatar_key = 'wave' where id = $1", [classroom]), { code: '42501' });
    const [privileges] = await rows(`select
      has_table_privilege('authenticated', 'public.classes', 'UPDATE') as can_update,
      has_column_privilege('authenticated', 'public.classes', 'avatar_key', 'UPDATE') as can_update_avatar,
      has_table_privilege('authenticated', 'public.classes', 'INSERT') as can_insert,
      has_table_privilege('authenticated', 'public.classes', 'DELETE') as can_delete,
      has_function_privilege('anon', 'public.set_class_avatar(uuid,text)', 'EXECUTE') as anon_execute,
      has_function_privilege('anon', 'private.set_class_avatar(uuid,text)', 'EXECUTE') as anon_private_execute,
      has_function_privilege('authenticated', 'public.set_class_avatar(uuid,text)', 'EXECUTE') as authenticated_execute
    `);
    assert.deepEqual(privileges, {
      can_update: false, can_update_avatar: false, can_insert: false, can_delete: false,
      anon_execute: false, anon_private_execute: false, authenticated_execute: true,
    });
    assert.deepEqual(await rows(`select n.nspname as schema, p.prosecdef, p.proconfig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.proname = 'set_class_avatar' order by n.nspname`), [
      { schema: 'private', prosecdef: true, proconfig: ['search_path=""'] },
      { schema: 'public', prosecdef: false, proconfig: ['search_path=""'] },
    ]);
  });
});
