import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

test('create-student protects account creation, enrollment and failure recovery', async (t) => {
  const classId = '11111111-1111-1111-1111-111111111111'
  const studentId = '22222222-2222-2222-2222-222222222222'
  const teacherId = '33333333-3333-3333-3333-333333333333'
  const payload = {
    classId,
    name: ' Aisha Khan ',
    email: ' Aisha@Example.test ',
    password: 'orchid river copper dawn',
  }
  const env = {
    SUPABASE_URL: 'https://example.test',
    SUPABASE_PUBLISHABLE_KEY: 'public-fixture',
    SUPABASE_SECRET_KEY: 'secret-fixture',
  }
  let handle,
    calls = [],
    mode = 'ok'
  const oldDeno = globalThis.Deno
  globalThis.Deno = {
    env: { get: (name) => env[name] },
    serve: (handler) => {
      handle = handler
    },
  }
  t.after(() => {
    globalThis.Deno = oldDeno
  })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    const call = {
      path: url.pathname,
      method: req.method,
      key: req.headers.get('apikey'),
      query: url.search,
      body: req.body ? await req.json() : null,
    }
    calls.push(call)
    if (call.path === '/auth/v1/user')
      return mode === 'invalid-session'
        ? Response.json({ error_code: 'bad_jwt' }, { status: 401 })
        : Response.json({ id: teacherId, is_anonymous: mode === 'anonymous' })
    if (call.path === '/rest/v1/memberships' && call.key === 'public-fixture') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + teacherId)
      assert.equal(url.searchParams.get('class_id'), 'eq.' + classId)
      return Response.json(
        mode === 'student' ? { role: 'student' } : mode === 'outsider' ? null : { role: 'teacher' },
      )
    }
    if (call.path === '/auth/v1/admin/users') {
      assert.equal(call.key, 'secret-fixture')
      assert.deepEqual(call.body, {
        email: 'aisha@example.test',
        password: payload.password,
        email_confirm: true,
      })
      if (mode === 'existing')
        return Response.json(
          { error_code: 'email_exists', msg: payload.password + env.SUPABASE_SECRET_KEY },
          { status: 422 },
        )
      return Response.json({ id: studentId, email: 'aisha@example.test' })
    }
    if (call.path === '/rest/v1/rpc/enroll_new_student') {
      assert.deepEqual(call.body, {
        p_teacher_id: teacherId,
        p_class_id: classId,
        p_student_id: studentId,
        p_display_name: 'Aisha Khan',
      })
      return mode === 'ok'
        ? Response.json(null)
        : Response.json({ message: 'enrollment unavailable' }, { status: 400 })
    }
    if (call.path === '/rest/v1/memberships') {
      assert.equal(call.key, 'secret-fixture')
      assert.equal(url.searchParams.get('user_id'), 'eq.' + studentId)
      if (mode === 'unknown') return Response.json({ message: 'read failed' }, { status: 400 })
      if (mode === 'committed') return Response.json([{ class_id: classId, role: 'student' }])
      if (mode === 'other-membership')
        return Response.json([{ class_id: 'other', role: 'student' }])
      return Response.json([])
    }
    assert.fail('Unexpected privileged request')
  })
  const hook = registerHooks({
    resolve: (s, c, next) =>
      next(s.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js'), c),
  })
  try {
    await import('./index.ts')
  } finally {
    hook.deregister()
  }
  async function request(
    status,
    { body = payload, authorization = 'Bearer caller-fixture', method = 'POST' } = {},
  ) {
    calls = []
    const r = await handle(
      new Request('https://example.test/functions/v1/create-student', {
        method,
        headers: { authorization },
        body: method === 'POST' ? JSON.stringify(body) : undefined,
      }),
    )
    assert.equal(r.status, status)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    if (status === 204) return
    const data = await r.json()
    if (status === 200) assert.deepEqual(data, { ok: true, studentId })
    else assert.deepEqual(Object.keys(data), ['error'])
    assert.equal(JSON.stringify(data).includes(payload.password), false)
    assert.equal(JSON.stringify(data).includes(env.SUPABASE_SECRET_KEY), false)
    return data
  }
  await request(204, { method: 'OPTIONS' })
  await request(405, { method: 'GET' })
  await request(401, { authorization: '' })
  for (const changes of [
    { name: '123' },
    { name: '\u202eAisha' },
    { email: 'bad email' },
    { classId: 'bad' },
    { password: 'Password123456' },
  ]) {
    await request(400, { body: { ...payload, ...changes } })
    assert.equal(calls.length, 0)
  }
  for (const current of ['invalid-session', 'anonymous']) {
    mode = current
    await request(401)
    assert.equal(calls.length, 1)
  }
  for (const current of ['student', 'outsider']) {
    mode = current
    await request(403)
    assert.equal(calls.length, 2)
  }
  mode = 'existing'
  await request(409)
  assert.equal(calls.length, 3)
  mode = 'ok'
  await request(200, { body: { ...payload, role: 'teacher', teacherId: 'attacker' } })
  assert.equal(calls.length, 4)
  mode = 'committed'
  await request(200)
  assert.equal(
    calls.some((c) => c.method === 'DELETE'),
    false,
  )
  for (const current of ['rollback', 'unknown', 'other-membership']) {
    mode = current
    assert.match((await request(503)).error, /Contact the app owner/)
    assert.equal(
      calls.some((c) => c.method === 'DELETE'),
      false,
    )
  }
})
