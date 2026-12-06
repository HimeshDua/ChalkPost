import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupSchema, visibleGroupErrors } from '../src/features/tests/group-validation.ts'
import { sharedLabel } from '../src/domain/classroom.ts'

const schema = groupSchema(20, 2, new Set(['a', 'b', 'c']))
const input = {
  kind: 'team',
  label: '  Blue  ',
  marks: '15.75',
  members: ['a', 'b'],
  answers: [{ question_index: 0, student_id: 'a', points: '15.75' }],
}
test('one score is kept intact, including zero, with a visible team label', () => {
  const result = schema.parse(input)
  assert.equal(result.marks, 15.75)
  assert.equal(result.label, 'Blue')
  assert.equal(schema.parse({ ...input, marks: '0', answers: [{question_index: 0, student_id: 'a', points: '0'}] }).marks, 0)
  assert.equal(sharedLabel({ group_kind: 'team', group_label: 'Blue' }), 'Team · Blue')
  assert.equal(sharedLabel({ group_label: null }), '')
})
test('reject invalid scores, duplicate or ineligible members, and invisible labels', () => {
  for (const patch of [
    { marks: '' },
    { marks: '21' },
    { marks: '1.234' },
    { members: ['a'] },
    { members: ['a', 'a'] },
    { members: ['a', 'd'] },
    { label: '\u200b' },
  ]) {
    assert.equal(schema.safeParse({ ...input, ...patch }).success, false)
  }
})
test('only one selected member may answer a given question', () => {
  for (const answers of [
    [...input.answers, ...input.answers],
    [{ question_index: 2, student_id: 'a', points: '15.75' }],
    [{ question_index: 0, student_id: 'c' }],
  ]) {
    assert.equal(schema.safeParse({ ...input, answers }).success, false)
  }
})

test('team points sum to the total and validate each answered question', () => {
  const answers = [{question_index: 0, student_id: 'a', points: '3.25'}, {question_index: 1, student_id: 'b', points: '4'}]
  assert.equal(schema.parse({...input, marks: '7.25', answers}).marks, 7.25)
  for (const points of ['', '-1', '21', '1.001', 'Infinity']) {
    assert.equal(schema.safeParse({...input, answers:[{question_index:0,student_id:'a',points}]}).success, false)
  }
  assert.equal(schema.safeParse({...input, marks:'16'}).success, false)
  assert.equal(schema.parse({...input, kind:'group',answers:[]}).marks,15.75)
  assert.equal(schema.safeParse({...input, kind:'group'}).success,false)
})

test('members are limited to the server maximum of 100', () => {
  const members = Array.from({length: 101}, (_, i) => 'student-' + i)
  const many = groupSchema(20, 2, new Set(members))
  assert.equal(many.safeParse({...input, kind:'group', members:members.slice(0,100), answers:[]}).success, true)
  assert.equal(many.safeParse({...input, kind:'group', members, answers:[]}).success, false)
})

test('touched errors remain independent and point feedback follows question identity', () => {
  const issues = {label:'Enter a name.', marks:'Too many points.', members:'Choose two.', 'answers.0.points':'Enter points.'}
  const touched = new Set(['label'])
  assert.deepEqual(visibleGroupErrors(issues,touched,false,[4]),{label:'Enter a name.'})
  touched.add('points.4')
  touched.add('marks')
  assert.deepEqual(visibleGroupErrors(issues,touched,false,[4]),{
    label:'Enter a name.',marks:'Too many points.','answers.0.points':'Enter points.',
  })
  assert.deepEqual(visibleGroupErrors(issues,touched,false,[3]),{label:'Enter a name.',marks:'Too many points.'})
  assert.deepEqual(visibleGroupErrors(issues,new Set(),true,[4]),issues)
  assert.deepEqual(visibleGroupErrors({members:'Choose two.'},touched,false,[4]),{})
})
