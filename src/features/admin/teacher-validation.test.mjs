import test from 'node:test'
import assert from 'node:assert/strict'
import { teacherSchema, teacherClassesSchema } from './teacher-validation.ts'

const classId = '3fb4fa7f-f9ce-46a3-96bd-0d2a343ad162'
const input = {
  displayName: '  Sara Khan  ',
  email: ' SARA@example.com ',
  password: 'Classroom-River-82!',
  confirmPassword: 'Classroom-River-82!',
  classIds: [classId],
}

test('teacher details reuse name, email and password validation', () => {
  const parsed = teacherSchema.parse(input)
  assert.equal(parsed.displayName, 'Sara Khan')
  assert.equal(parsed.email, 'sara@example.com')
  for (const change of [
    { displayName: '123' }, { email: 'invalid' }, { password: 'short', confirmPassword: 'short' },
    { confirmPassword: 'different' },
  ]) assert.equal(teacherSchema.safeParse({ ...input, ...change }).success, false)
})

test('teacher needs between one and 100 unique valid classes', () => {
  for (const classIds of [[], ['invalid'], [classId, classId], Array(101).fill(classId)]) {
    assert.equal(teacherSchema.safeParse({ ...input, classIds }).success, false)
  }
  assert.equal(teacherSchema.safeParse(input).success, true)
})

test('class list accepts an empty list and rejects malformed server data', () => {
  assert.equal(teacherClassesSchema.safeParse({ classes: [] }).success, true)
  assert.deepEqual(teacherClassesSchema.parse({ classes: [{ id: classId, name: 'Year 8' }] }).classes, [{ id: classId, name: 'Year 8' }])
  for (const payload of [null, {}, { classes: [{ id: 'bad', name: 'Year 8' }] }, { classes: [{ id: classId, name: '' }] }]) {
    assert.equal(teacherClassesSchema.safeParse(payload).success, false)
  }
})

test('teacher picture is optional and only existing profile pictures are accepted', () => {
  assert.equal(teacherSchema.parse(input).avatarKey, undefined)
  for (const avatarKey of ['owl', 'fox', 'dot']) {
    assert.equal(teacherSchema.parse({ ...input, avatarKey }).avatarKey, avatarKey)
  }
  for (const avatarKey of ['', 'unknown', null]) {
    assert.equal(teacherSchema.safeParse({ ...input, avatarKey }).success, false)
  }
})

test('class list preserves saved emblems and supports older responses', () => {
  const rows = [
    { id: classId, name: 'Year 8', avatar_key: 'orbit' },
    { id: classId, name: 'Year 9', avatar_key: null },
    { id: classId, name: 'Year 10' },
  ]
  assert.deepEqual(teacherClassesSchema.parse({ classes: rows }), { classes: rows, supportsTeacherAvatar: false })
  assert.equal(teacherClassesSchema.parse({ classes: rows, supportsTeacherAvatar: true }).supportsTeacherAvatar, true)
})
