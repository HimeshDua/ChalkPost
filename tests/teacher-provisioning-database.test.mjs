import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { avatarKeys } from '../src/domain/avatar.ts'
import { PGlite } from '@electric-sql/pglite'

test('teacher provisioning atomically creates memberships/profile only for a fresh authorized account', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  const [admin, ordinary, teacher, classA, classB, missing] = [1, 2, 3, 4, 5, 6].map(id)
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const file of ['20261205000000_manual_tests.sql', '20261205000100_assignment_attendance.sql', '20261205000200_profiles_and_class_rosters.sql', '20261206120000_profile_pictures.sql', '20261206165626_teacher_provisioning.sql', '20261206171817_teacher_provisioning_avatar.sql'])
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'))
  await db.query('insert into auth.users (id,raw_app_meta_data) values ($1,$2),($3,$4)', [admin, { chalkpost_role: 'super_admin' }, ordinary, { chalkpost_role: 'teacher' }])
  await db.query('insert into public.classes values ($1,$2),($3,$4)', [classA, 'Class A', classB, 'Class B'])
  const metadata = (changes = {}) => ({ provider: 'email', providers: ['email'], chalkpost_teacher_provision: { actor_id: admin, display_name: '  Aisha Khan  ', class_ids: [classA, classB], ...changes } })
  const create = (user, appMetadata) => db.query('insert into auth.users (id,email,raw_app_meta_data) values ($1,$2,$3)', [user, `${user}@example.test`, appMetadata])
  const failedId = id(7)
  for (const change of [{ actor_id: ordinary }, { actor_id: missing }, { actor_id: 'not-a-uuid' }, { display_name: '' }, { display_name: '123' }, { display_name: '\u202eAisha' }, { class_ids: [] }, { class_ids: [classA, classA] }, { class_ids: [classA, missing] }, { class_ids: [null] }, { class_ids: 'bad' }, { avatar_key: 'unknown' }, { avatar_key: '' }, { avatar_key: null }, { avatar_key: 42 }]) {
    await assert.rejects(create(failedId, metadata(change)))
    assert.deepEqual((await db.query('select id from auth.users where id=$1', [failedId])).rows, [])
    assert.deepEqual((await db.query('select * from public.memberships where user_id=$1', [failedId])).rows, [])
    assert.deepEqual((await db.query('select * from public.profiles where user_id=$1', [failedId])).rows, [])
  }
  await create(teacher, metadata())
  assert.deepEqual((await db.query('select class_id,role,display_name from public.memberships where user_id=$1 order by class_id', [teacher])).rows, [classA, classB].map((class_id) => ({ class_id, role: 'teacher', display_name: 'Aisha Khan' })))
  assert.deepEqual((await db.query('select display_name,avatar_key from public.profiles where user_id=$1', [teacher])).rows, [{ display_name: 'Aisha Khan', avatar_key: 'owl' }])
  assert.deepEqual((await db.query('select raw_app_meta_data from auth.users where id=$1', [teacher])).rows, [{ raw_app_meta_data: { provider: 'email', providers: ['email'] } }])
  // GoTrue inserts first, then persists AppMetaData in the same transaction.
  const delayedTeacher = id(9)
  await db.exec('begin')
  await create(delayedTeacher, { provider: 'email' })
  await db.query('update auth.users set raw_app_meta_data=$1 where id=$2', [metadata({ avatar_key: 'dot' }), delayedTeacher])
  assert.deepEqual((await db.query('select * from public.memberships where user_id=$1', [delayedTeacher])).rows, [])
  await db.exec('commit')
  assert.deepEqual((await db.query('select class_id,role from public.memberships where user_id=$1 order by class_id', [delayedTeacher])).rows, [classA, classB].map((class_id) => ({ class_id, role: 'teacher' })))
  assert.deepEqual((await db.query('select raw_app_meta_data from auth.users where id=$1', [delayedTeacher])).rows, [{ raw_app_meta_data: { provider: 'email', providers: ['email'] } }])
  assert.deepEqual((await db.query('select avatar_key from public.profiles where user_id=$1', [delayedTeacher])).rows, [{ avatar_key: 'dot' }])
  for (const [index, avatarKey] of avatarKeys.entries()) {
    const avatarTeacher = id(20 + index)
    await create(avatarTeacher, metadata({ avatar_key: avatarKey }))
    assert.deepEqual((await db.query('select avatar_key from public.profiles where user_id=$1', [avatarTeacher])).rows, [{ avatar_key: avatarKey }])
  }
  const deferredFailure = id(10)
  await db.exec('begin')
  await create(deferredFailure, { provider: 'email' })
  await db.query('update auth.users set raw_app_meta_data=$1 where id=$2', [metadata({ class_ids: [classA, missing] }), deferredFailure])
  await assert.rejects(db.exec('commit'), { code: '22023' })
  await db.exec('rollback')
  for (const table of ['auth.users', 'public.profiles', 'public.memberships'])
    assert.deepEqual((await db.query(`select * from ${table} where ${table === 'auth.users' ? 'id' : 'user_id'}=$1`, [deferredFailure])).rows, [])
  // Updating an existing account with a marker never attaches it to a class.
  await db.query('update auth.users set raw_app_meta_data=$1 where id=$2', [metadata(), ordinary])
  assert.deepEqual((await db.query('select * from public.memberships where user_id=$1', [ordinary])).rows, [])
  // User-controlled metadata does not activate the trigger or authorize an actor.
  const spoof = id(8)
  await db.query('insert into auth.users (id,raw_user_meta_data) values ($1,$2)', [spoof, metadata()])
  assert.deepEqual((await db.query('select * from public.memberships where user_id=$1', [spoof])).rows, [])
  await assert.rejects(create(failedId, metadata({ actor_id: spoof })), { code: '42501' })
  // Even a late membership failure rolls back the new account and earlier rows.
  await db.exec(`create function private.reject_second_class() returns trigger language plpgsql as $$ begin if new.class_id = '${classB}'::uuid then raise exception 'fixture failure'; end if; return new; end $$; create trigger reject_second_class before insert on public.memberships for each row execute function private.reject_second_class();`)
  await assert.rejects(create(failedId, metadata()), /fixture failure/)
  for (const table of ['auth.users', 'public.profiles', 'public.memberships'])
    assert.deepEqual((await db.query(`select * from ${table} where ${table === 'auth.users' ? 'id' : 'user_id'}=$1`, [failedId])).rows, [])
  await db.query('update auth.users set raw_app_meta_data=$1 where id=$2', [{ chalkpost_role: 'teacher' }, admin])
  await assert.rejects(create(failedId, metadata()), { code: '42501' })
  // The migration gate is service-only and verifies the trigger is active/deferred.
  await db.exec('set role service_role')
  assert.deepEqual((await db.query('select public.teacher_provisioning_ready() as base_ready, public.teacher_provisioning_avatar_ready() as ready')).rows, [{ base_ready: true, ready: true }])
  await db.exec('reset role; alter table auth.users disable trigger chalkpost_provision_new_teacher')
  await db.exec('set role service_role')
  assert.deepEqual((await db.query('select public.teacher_provisioning_ready() as base_ready, public.teacher_provisioning_avatar_ready() as ready')).rows, [{ base_ready: false, ready: false }])
  await db.exec('reset role; alter table auth.users enable trigger chalkpost_provision_new_teacher')
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(db.query('select public.teacher_provisioning_ready()'), { code: '42501' })
    await assert.rejects(db.query('select public.teacher_provisioning_avatar_ready()'), { code: '42501' })
    await db.exec('reset role')
  }
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(db.query('select private.provision_new_teacher()'), { code: '42501' })
    await db.exec('reset role')
  }
})
