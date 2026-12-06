import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const uuid = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const [teacher, otherTeacher, one, two, three, outsider, classId, otherClass] = [1,2,3,4,5,6,7,8].map(uuid)
const questions = [{ text: 'First question?' }, { text: 'Second question?' }]

test('group marks preserve individual results and private attribution', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const filename of ['20261205000000_manual_tests.sql', '20261205000100_assignment_attendance.sql', '20261205175800_shared_group_results.sql', '20261205190000_team_question_points.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/'+filename, import.meta.url), 'utf8'))
  }
  for (const id of [teacher, otherTeacher, one, two, three, outsider]) await db.query('insert into auth.users values ($1)', [id])
  await db.query("insert into public.classes values ($1, 'A'), ($2, 'B')", [classId, otherClass])
  for (const [c,id,role] of [[classId,teacher,'teacher'],[otherClass,otherTeacher,'teacher'],[classId,one,'student'],[classId,two,'student'],[classId,three,'student'],[otherClass,outsider,'student']]) {
    await db.query('insert into public.memberships values ($1,$2,$3,$4)', [c,id,role,role])
  }
  const assume = async id => {
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  }
  const rows = async (sql,params) => (await db.query(sql,params)).rows
  const makeTest = async (recipients=[one,two,three]) => {
    await assume(teacher)
    const [{id}] = await rows('select public.save_test(null,$1,$2,$3,$4,20) id',[classId,'Group exercise','Math',JSON.stringify(questions)])
    await db.query('select public.publish_test($1,$2,$3,$4,$5,20)',[id,recipients,'Group exercise','Math',JSON.stringify(questions)])
    return id
  }
  const members = ids => ids.map(student_id=>({student_id,submitted_at:null}))
  const approve = (id, options={}) => db.query('select public.approve_group_marks($1,$2,$3,$4,$5,$6,$7)',[
    id,options.groupId??uuid(100),options.label??'Team A',options.kind??'team',options.marks??15,
    JSON.stringify(options.members??members([one,two])),JSON.stringify(options.answers??[{question_index:0,student_id:one,points:15}]),
  ])
  const results = id => rows('select student_id, approved_marks, group_id, group_label, group_kind, submitted_marks, submitted_at::text from public.assignments where test_id=$1 order by student_id',[id])

  await t.test('teacher gets atomic separate marks and a retry does not change them', async()=>{
    const id=await makeTest()
    await assume(one)
    await db.query('select public.submit_marks($1,12)',[id])
    const [{submitted_at}] = await rows('select submitted_at::text from public.assignments where test_id=$1',[id])
    await assume(teacher)
    const selected=[{student_id:one,submitted_at},{student_id:two,submitted_at:null}]
    await approve(id,{members:selected,label:'  Team A  '})
    const saved=await results(id)
    assert.equal(saved.filter(row=>row.approved_marks==='15').length,2)
    assert.equal(saved[0].submitted_marks,'12')
    assert.equal(saved[0].submitted_at,submitted_at)
    assert.equal(saved[0].group_label,'Team A')
    assert.equal(saved[0].group_kind,'team')
    assert.equal(saved[2].group_id,null)
    await approve(id,{members:selected.reverse()})
    assert.deepEqual(await results(id),saved)
    await assert.rejects(approve(id,{members:selected,marks:16,answers:[{question_index:0,student_id:one,points:16}]}),{code:'40001'})
    const [group]=await rows('select * from public.get_test_groups($1)',[id])
    assert.deepEqual(group.student_ids,[one,two])
    assert.deepEqual(group.answers,[{question_index:0,student_id:one,points:15}])
    await assert.rejects(db.query('select public.approve_marks($1,$2,18,$3)',[id,one,submitted_at]),{code:'22023'})
    await assert.rejects(db.query('select public.set_assignment_absence($1,$2,true,$3)',[id,one,submitted_at]),{code:'22023'})
    await assume(one)
    const visible=await results(id)
    assert.equal(visible.length,1)
    assert.equal(visible[0].group_label,'Team A')
    await assert.rejects(rows('select * from public.get_test_groups($1)',[id]),{code:'42501'})
    await assert.rejects(rows('select * from private.group_results'),{code:'42501'})
  })

  await t.test('two teams receive totals from durable per-question points', async()=>{
    const fourth=uuid(9)
    await db.exec('reset role')
    await db.query('insert into auth.users values ($1)',[fourth])
    await db.query('insert into public.memberships values ($1,$2,$3,$4)',[classId,fourth,'student','Fourth'])
    const id=await makeTest([one,two,three,fourth])
    await approve(id,{marks:7.25,answers:[{question_index:0,student_id:one,points:3},{question_index:1,student_id:two,points:4.25}]})
    await approve(id,{groupId:uuid(101),label:'Team B',marks:2,members:members([three,fourth]),answers:[{question_index:1,student_id:fourth,points:2}]})
    const groups=await rows('select * from public.get_test_groups($1)',[id])
    assert.equal(groups.length,2)
    assert.deepEqual(groups.map(g=>g.marks).sort(),['2','7.25'])
    assert.deepEqual(groups.find(g=>g.label==='Team B').answers,[{question_index:1,student_id:fourth,points:2}])
    assert.deepEqual((await results(id)).map(row=>row.approved_marks),['7.25','7.25','2','2'])
  })

  await t.test('reject mismatched team totals and invalid question points atomically',async()=>{
    const id=await makeTest()
    for(const answers of [
      [{question_index:0,student_id:one}],
      [{question_index:0,student_id:one,points:'15'}],
      [{question_index:0,student_id:one,points:-1}],
      [{question_index:0,student_id:one,points:15.001}],
      [{question_index:0,student_id:one,points:14}],
      [{question_index:0,student_id:one,points:10},{question_index:1,student_id:two,points:10}],
    ]) await assert.rejects(approve(id,{answers}),{code:'22023'})
    assert.ok((await results(id)).every(row=>row.approved_marks===null))
    await approve(id,{marks:0,answers:[]})
    assert.equal((await results(id))[0].approved_marks,'0')
  })

  await t.test('students, outsiders and unauthenticated callers cannot approve or read attribution',async()=>{
    const id=await makeTest()
    for(const user of [one,otherTeacher,outsider]){
      await assume(user)
      await assert.rejects(approve(id),{code:'42501'})
      await assert.rejects(rows('select * from public.get_test_groups($1)',[id]),{code:'42501'})
    }
    await db.exec('reset role; set role anon')
    await assert.rejects(approve(id),{code:'42501'})
    await assume(teacher)
    assert.ok((await results(id)).every(row=>row.approved_marks===null))
  })

  await t.test('validates labels, numeric bounds, membership and question attribution',async()=>{
    const id=await makeTest()
    for(const options of [
      {label:''},{label:'x'.repeat(81)},{label:'A\nB'},{kind:'individual'},
      {marks:-1},{marks:21},{marks:'NaN'},{marks:'Infinity'},{marks:1.001},
      {members:members([one])},{members:members([one,one])},{members:members([one,outsider])},
      {members:[{student_id:one},...members([two])]},
      {answers:[{question_index:0,student_id:outsider}]},
      {answers:[{question_index:2,student_id:one}]},
      {answers:[{question_index:0.5,student_id:one}]},
      {answers:[{question_index:0,student_id:one,points:15},{question_index:0,student_id:two}]},
    ]) await assert.rejects(approve(id,options),{code:'22023'})
    assert.ok((await results(id)).every(row=>row.approved_marks===null))
    assert.deepEqual(await rows('select * from public.get_test_groups($1)',[id]),[])
    await approve(id,{kind:'group',answers:[]})
    assert.equal((await results(id))[0].group_kind,'group')
  })

  await t.test('stale submissions, absent students and existing approvals abort the entire group',async()=>{
    const id=await makeTest()
    await assume(two)
    await db.query('select public.submit_marks($1,7)',[id])
    await assume(teacher)
    await assert.rejects(approve(id),{code:'40001'})
    assert.ok((await results(id)).every(row=>row.approved_marks===null))
    await db.query('select public.set_assignment_absence($1,$2,true,null)',[id,three])
    await assert.rejects(approve(id,{members:members([one,three]),kind:'group',answers:[]}),{code:'40001'})
    await db.query('select public.approve_marks($1,$2,10,null)',[id,one])
    const [{submitted_at}]=await rows('select submitted_at::text from public.assignments where test_id=$1 and student_id=$2',[id,two])
    await assert.rejects(approve(id,{members:[{student_id:one,submitted_at:null},{student_id:two,submitted_at}]}),{code:'40001'})
    assert.equal((await results(id))[1].approved_marks,null)
  })

  await t.test('drafts and students outside the published recipient list cannot receive group marks',async()=>{
    await assume(teacher)
    const [{id}]=await rows('select public.save_test(null,$1,$2,$3,$4,20) id',[classId,'Selected recipients','Math',JSON.stringify(questions)])
    await assert.rejects(approve(id),{code:'42501'})
    await db.query('select public.publish_test($1,$2,$3,$4,$5,20)',[id,[one,three],'Selected recipients','Math',JSON.stringify(questions)])
    await assert.rejects(approve(id),{code:'22023'})
    assert.ok((await results(id)).every(row=>row.approved_marks===null))
    await assert.rejects(db.query('update public.assignments set group_label=$1 where test_id=$2',['Forged',id]),{code:'42501'})
  })
})
