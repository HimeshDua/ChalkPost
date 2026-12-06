import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const [teacher, otherTeacher, student, classId] = [1,2,3,4].map(id)

test('subject library enforces owner access, storage accounting and AI limits', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const filename of ['20261205000000_manual_tests.sql','20261205180428_subject_library.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8'))
  }
  await db.query('insert into auth.users values ($1),($2),($3)',[teacher,otherTeacher,student])
  await db.query("insert into public.classes values ($1,'Class A')",[classId])
  for (const [user,role] of [[teacher,'teacher'],[otherTeacher,'teacher'],[student,'student']]) {
    await db.query('insert into public.memberships values ($1,$2,$3,$4)',[classId,user,role,role])
  }
  const as = async user => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user])
  }
  const rows = async (sql,args) => (await db.query(sql,args)).rows
  const subject = async name => (await rows('insert into public.subjects(name) values ($1) returning *',[name]))[0]
  const source = async (subjectId,bytes=10,content='Source notes') => (await rows(
    "insert into public.subject_sources(subject_id,title,kind,byte_size,content) values ($1,'Notes','notes',$2,$3) returning *",
    [subjectId,bytes,content],
  ))[0]
  const used = async subjectId => (await rows('select used_bytes from public.subjects where id=$1',[subjectId]))[0]?.used_bytes
  const quota = async () => (await rows('select public.consume_ai_quota() allowed'))[0].allowed

  await t.test('teachers manage only their own subjects and sources',async()=>{
    await as(teacher)
    const own=await subject('Physics')
    assert.equal(own.owner_id,teacher)
    const entry=await source(own.id)
    await db.query("update public.subjects set name='Physics 2' where id=$1",[own.id])
    await db.query("update public.subject_sources set title='Past exam',kind='past_paper' where id=$1",[entry.id])
    await assert.rejects(db.query('update public.subjects set owner_id=$1 where id=$2',[otherTeacher,own.id]),{code:'42501'})
    await assert.rejects(db.query('update public.subjects set used_bytes=0 where id=$1',[own.id]),{code:'42501'})
    await assert.rejects(db.query("insert into public.subjects(name,owner_id) values ('Forged',$1)",[otherTeacher]),{code:'42501'})
    await as(otherTeacher)
    assert.deepEqual(await rows('select * from public.subjects where id=$1',[own.id]),[])
    assert.deepEqual(await rows('select * from public.subject_sources where id=$1',[entry.id]),[])
    await assert.rejects(source(own.id),{code:'42501'})
    assert.equal((await db.query('delete from public.subject_sources where id=$1',[entry.id])).affectedRows,0)
    await as(student)
    assert.deepEqual(await rows('select * from public.subjects'),[])
    assert.deepEqual(await rows('select * from public.subject_sources'),[])
    await assert.rejects(subject('Student subject'),{code:'42501'})
    await assert.rejects(source(own.id),{code:'42501'})
    await db.exec('set role anon')
    await assert.rejects(rows('select * from public.subjects'),{code:'42501'})
    await assert.rejects(quota(),{code:'42501'})
  })

  await t.test('counts actual UTF-8 bytes and maintains quota on edits and deletes',async()=>{
    await as(teacher)
    const own=await subject('Chemistry')
    const a=await source(own.id,1,'é'.repeat(10))
    assert.equal(a.byte_size,20)
    assert.equal(await used(own.id),20)
    await db.query('update public.subject_sources set content=$1,byte_size=1 where id=$2',['é'.repeat(20),a.id])
    assert.equal(await used(own.id),40)
    const b=await source(own.id,100,'small PDF extraction')
    assert.equal(await used(own.id),140)
    await db.query('delete from public.subject_sources where id=$1',[b.id])
    assert.equal(await used(own.id),40)
    await db.query('delete from public.subjects where id=$1',[own.id])
    assert.deepEqual(await rows('select * from public.subject_sources where subject_id=$1',[own.id]),[])
  })

  await t.test('10 MiB capacity rejects excess writes without changing stored totals',async()=>{
    await as(teacher)
    const own=await subject('Capacity')
    const a=await source(own.id,10485750,'first')
    await source(own.id,10,'second')
    assert.equal(await used(own.id),10485760)
    await assert.rejects(source(own.id,1,'x'),{code:'22023'})
    await assert.rejects(db.query('update public.subject_sources set byte_size=10485760 where id=$1',[a.id]),{code:'22023'})
    assert.equal(await used(own.id),10485760)
    await assert.rejects(db.query("update public.subject_sources set content='' where id=$1",[a.id]),{code:'23514'})
    assert.equal(await used(own.id),10485760)
    await db.query('delete from public.subject_sources where id=$1',[a.id])
    assert.equal(await used(own.id),10)
    await source(own.id,10485750,'replacement')
    assert.equal(await used(own.id),10485760)
  })

  await t.test('validation failures roll back quota updates and foreign keys stay immutable',async()=>{
    await as(teacher)
    const a=await subject('A'), b=await subject('B')
    const s=await source(a.id)
    await assert.rejects(db.query('update public.subject_sources set subject_id=$1 where id=$2',[b.id,s.id]),{code:'42501'})
    for(const name of ['', 'x'.repeat(121), 'Line\nbreak']) await assert.rejects(subject(name),{code:'23514'})
    for(const bytes of [-1,0,10485761]) await assert.rejects(source(a.id,bytes),{code:'22023'})
    await assert.rejects(db.query("insert into public.subject_sources(subject_id,title,kind,byte_size,content) values ($1,'Invalid','unknown',40,'test')",[a.id]),{code:'23514'})
    assert.equal(await used(a.id),12)
  })

  await t.test('rate limits are per teacher and cannot be reset by clients',async()=>{
    await as(teacher)
    for(let i=0;i<12;i++)assert.equal(await quota(),true)
    assert.equal(await quota(),false)
    await assert.rejects(rows('select * from private.ai_usage'),{code:'42501'})
    await assert.rejects(db.query('delete from private.ai_usage'),{code:'42501'})
    await as(otherTeacher)
    assert.equal(await quota(),true)
    await as(student)
    await assert.rejects(quota(),{code:'42501'})
    await db.exec('reset role')
    await db.query("update private.ai_usage set window_started_at=now()-interval '2 minutes',day_requests=99 where user_id=$1",[teacher])
    await as(teacher)
    assert.equal(await quota(),true)
    assert.equal(await quota(),false)
    await db.exec('reset role')
    await db.query("update private.ai_usage set window_started_at=now()-interval '2 minutes',usage_day=current_date-1 where user_id=$1",[teacher])
    await as(teacher)
    assert.equal(await quota(),true)
  })

  await t.test('revoking all teacher memberships removes access and generation permission',async()=>{
    await as(otherTeacher)
    const owned=await subject('Revoked')
    await source(owned.id)
    await db.exec('reset role')
    await db.query('delete from public.memberships where user_id=$1',[otherTeacher])
    await as(otherTeacher)
    assert.deepEqual(await rows('select * from public.subjects'),[])
    assert.deepEqual(await rows('select * from public.subject_sources'),[])
    await assert.rejects(quota(),{code:'42501'})
  })
})
