import { deepEqual, equal, rejects } from 'node:assert/strict'
import { test } from 'node:test'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { enrollmentSchema } from '../src/features/classes/enrollment-validation.ts'
import { enrollStudent } from '../src/features/classes/enrollment.ts'

const valid = {
  classId: '11111111-1111-4111-8111-111111111111',
  name: '  Aisha Khan  ',
  email: '  Student@Example.com  ',
  password: 'copper river orchard moon',
  confirmPassword: 'copper river orchard moon',
}

test('student enrollment normalizes the login and name but preserves password input', () => {
  const parsed = enrollmentSchema.parse(valid)
  equal(parsed.email, 'student@example.com')
  equal(parsed.name, 'Aisha Khan')
  equal(parsed.password, valid.password)
  equal(enrollmentSchema.safeParse({ ...valid, email: 'not an email' }).success, false)
  equal(enrollmentSchema.safeParse({ ...valid, name: '12345' }).success, false)
  equal(enrollmentSchema.safeParse({ ...valid, confirmPassword: 'different words here' }).success, false)
  equal(enrollmentSchema.safeParse({ ...valid, classId: 'another class' }).success, false)
})

test('enrollment sends only account fields and requires a confirmed server result', async () => {
  const input = enrollmentSchema.parse(valid)
  const studentId = '22222222-2222-4222-8222-222222222222'
  const client = { functions: { invoke: async (functionName, request) => {
    equal(functionName, 'create-student')
    deepEqual(Object.keys(request.body).sort(), ['classId', 'email', 'name', 'password'])
    equal('confirmPassword' in request.body, false)
    return { data: { ok: true, studentId }, error: null }
  } } }
  equal(await enrollStudent(client, input), studentId)
  await rejects(enrollStudent({ functions: { invoke: async () => ({ data: {}, error: null }) } }, input), /Reopen the class and check the roster/)
})

test('enrollment displays safe server conflicts and hides transport error details', async () => {
  const response = new Response(JSON.stringify({ error: 'This login email is already in use.' }), { status: 409 })
  await rejects(enrollStudent({ functions: { invoke: async () => ({ data: null, error: new FunctionsHttpError(response) }) } }, valid), /already in use/)
  await rejects(enrollStudent({ functions: { invoke: async () => ({ data: null, error: new Error('internal transport details') }) } }, valid), /Reopen the class and check the roster before trying again/)
})

