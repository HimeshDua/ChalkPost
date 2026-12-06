import assert from 'node:assert/strict'
import test from 'node:test'
import { finishTeacherRecovery } from '../src/data/teacher-recovery.ts'

const input = { email: 'teacher@example.test', token: '123456', password: 'A sample phrase for this test' }
const url = 'https://classroom.example.test'
const uid = 'f535cf03-a07b-4bcf-8b51-ec4bd187070a'
const user = { id: uid, email: input.email, identities: [], app_metadata: {}, user_metadata: {} }
const expiry = Math.floor(Date.now() / 1000) + 3600
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const access = [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: uid, exp: expiry, role: 'authenticated' }), 'fixture'].join('.')

function mockAuth(t, { teacher = true, valid = true } = {}) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const endpoint = new URL(typeof path === 'string' ? path : path.url ?? path)
    const method = options?.method || 'GET'
    calls.push([method, endpoint.pathname])
    const json = body => Response.json(body)
    if (endpoint.pathname.endsWith('/verify')) {
      assert.equal(JSON.parse(options.body).type, 'recovery')
      if (!valid) return Response.json({ message: 'OTP expired', code: 'otp_expired' }, { status: 403 })
      return json({ access_token: access, refresh_token: 'fixture', expires_in: 3600, token_type: 'bearer', user })
    }
    if (endpoint.pathname === '/rest/v1/memberships') {
      assert.equal(endpoint.searchParams.get('user_id'), 'eq.' + uid)
      assert.equal(endpoint.searchParams.get('role'), 'eq.teacher')
      return json(teacher ? [{ role: 'teacher' }] : [])
    }
    if (endpoint.pathname.endsWith('/user') && method === 'PUT') {
      assert.equal(JSON.parse(options.body).password, input.password)
      return json(user)
    }
    if (endpoint.pathname.endsWith('/logout')) {
      assert.equal(endpoint.searchParams.get('scope'), 'local')
      return new Response(null, { status: 204 })
    }
    throw new Error('Unexpected test request')
  })
  return calls
}

test('verified teacher can reset using a recovery OTP and leaves the recovery session', async t => {
  const calls = mockAuth(t)
  await finishTeacherRecovery(input, url, 'public-test-key')
  assert.deepEqual(calls.map(c => c[1]), ['/auth/v1/verify', '/rest/v1/memberships', '/auth/v1/user', '/auth/v1/logout'])
})
test('student or removed teacher cannot update a password and the temporary session is discarded', async t => {
  const calls = mockAuth(t, { teacher: false })
  await assert.rejects(finishTeacherRecovery(input, url, 'public-test-key'), /invalid or has expired/)
  assert.deepEqual(calls.map(c => c[1]), ['/auth/v1/verify', '/rest/v1/memberships', '/auth/v1/logout'])
})
test('expired code cannot query membership or update a password', async t => {
  const calls = mockAuth(t, { valid: false })
  await assert.rejects(finishTeacherRecovery(input, url, 'public-test-key'), /invalid or has expired/)
  assert.equal(calls.length, 1)
})
test('local password policy is checked before spending the code', async t => {
  const calls = mockAuth(t)
  await assert.rejects(finishTeacherRecovery({ ...input, password: '1234' }, url, 'public-test-key'), /12 characters/)
  assert.equal(calls.length, 0)
})
