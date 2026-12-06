import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { avatarKeys } from '../../../src/domain/avatar.ts'

test('create-teacher authorizes current super admins and never changes an existing account', async (t) => {
  const classId = '11111111-1111-1111-1111-111111111111'
  const actorId = '22222222-2222-2222-2222-222222222222'
  const teacherId = '33333333-3333-3333-3333-333333333333'
  const payload = { action: 'create', email: ' Teacher@Example.test ', displayName: ' Aisha Khan ', password: 'orchid river copper dawn', classIds: [classId] }
  const env = { SUPABASE_URL: 'https://example.test', SUPABASE_PUBLISHABLE_KEY: 'public-fixture', SUPABASE_SECRET_KEY: 'secret-fixture' }
  let handle, calls = [], mode = 'ok', expectedAvatar, expectsAvatarGate
  const oldDeno = globalThis.Deno
  globalThis.Deno = { env: { get: (key) => env[key] }, serve: (handler) => { handle = handler } }
  t.after(() => { globalThis.Deno = oldDeno })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    const call = { path: url.pathname, method: req.method, key: req.headers.get('apikey'), body: req.body ? await req.json() : null }
    calls.push(call)
    if (call.path === '/auth/v1/user') {
      assert.equal(call.key, 'public-fixture')
      assert.equal(req.headers.get('authorization'), 'Bearer caller-fixture')
      if (mode === 'invalid-session') return Response.json({ error_code: 'bad_jwt' }, { status: 401 })
      if (mode === 'auth-unavailable') return Response.json({ msg: 'unavailable' }, { status: 503 })
      return Response.json({ id: actorId, is_anonymous: mode === 'anonymous', app_metadata: { chalkpost_role: ['teacher', 'student', 'spoofed', 'revoked'].includes(mode) ? mode : 'super_admin' }, user_metadata: { chalkpost_role: 'super_admin' } })
    }
    assert.equal(call.key, 'secret-fixture')
    if (['/rest/v1/rpc/teacher_provisioning_ready', '/rest/v1/rpc/teacher_provisioning_avatar_ready'].includes(call.path)) {
      assert.equal(call.path.endsWith('avatar_ready'), expectsAvatarGate)
      if (mode === 'migration-missing' || (mode === 'avatar-migration-missing' && call.path.endsWith('avatar_ready'))) return Response.json({ code: 'PGRST202', message: 'not found' }, { status: 404 })
      return Response.json(mode !== 'trigger-disabled')
    }
    if (call.path === '/rest/v1/classes') {
      if (mode === 'classes-unavailable') return Response.json({ message: 'private database failure' }, { status: 503 })
      if (url.searchParams.has('id')) {
        assert.equal(url.searchParams.get('id'), 'in.(' + classId + ')')
        return Response.json(mode === 'missing-class' ? [] : [{ id: classId }])
      }
      const selection = url.searchParams.get('select')
      if (mode === 'no-emblem-column' && selection === 'id,name,avatar_key') {
        assert.equal(url.searchParams.get('offset'), '0', 'only check the optional column once per list')
        return Response.json({ code: '42703', message: 'column does not exist' }, { status: 400 })
      }
      assert.equal(selection, mode === 'no-emblem-column' ? 'id,name' : 'id,name,avatar_key')
      assert.equal(url.searchParams.get('order'), 'id.asc')
      if (['pagination', 'no-emblem-column'].includes(mode) && url.searchParams.get('offset') === '0')
        return Response.json(Array.from({ length: 100 }, (_, i) => ({ id: String(i), name: 'Class ' + i, ...(mode === 'no-emblem-column' ? {} : { avatar_key: null }) })))
      return Response.json([{ id: classId, name: 'Class A', ...(mode === 'no-emblem-column' ? {} : { avatar_key: 'orbit' }) }])
    }
    if (call.path === '/auth/v1/admin/users') {
      assert.equal(call.method, 'POST')
      assert.deepEqual(call.body, { email: 'teacher@example.test', password: payload.password, email_confirm: true, app_metadata: { chalkpost_teacher_provision: { actor_id: actorId, display_name: 'Aisha Khan', class_ids: [classId], ...(expectedAvatar === undefined ? {} : { avatar_key: expectedAvatar }) } } })
      if (mode === 'existing') return Response.json({ error_code: 'email_exists', msg: payload.password + env.SUPABASE_SECRET_KEY }, { status: 422 })
      if (mode === 'weak-password') return Response.json({ error_code: 'weak_password' }, { status: 422 })
      if (mode === 'trigger-failed') return Response.json({ error_code: 'unexpected_failure', msg: 'private trigger details' }, { status: 500 })
      if (mode === 'lost-response') throw new Error('network failed after commit')
      return Response.json(mode === 'missing-user' ? {} : { id: teacherId })
    }
    assert.fail('Unexpected request: ' + call.path)
  })
  const hook = registerHooks({ resolve: (specifier, context, next) => next(specifier.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js'), context) })
  try { await import('./index.ts') } finally { hook.deregister() }
  async function request(status, { body = payload, method = 'POST', authorization = 'Bearer caller-fixture', raw } = {}) {
    calls = []
    expectedAvatar = body?.avatarKey
    expectsAvatarGate = body?.action === 'classes' || expectedAvatar !== undefined
    const response = await handle(new Request('https://example.test/functions/v1/create-teacher', { method, headers: { authorization }, body: method === 'POST' ? raw ?? JSON.stringify(body) : undefined }))
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (status === 204) return
    const result = await response.json()
    if (status !== 200) assert.deepEqual(Object.keys(result), ['error'])
    assert.equal(JSON.stringify(result).includes(payload.password), false)
    assert.equal(JSON.stringify(result).includes(env.SUPABASE_SECRET_KEY), false)
    assert.equal(JSON.stringify(result).includes('private'), false)
    return result
  }
  await request(204, { method: 'OPTIONS' })
  await request(405, { method: 'GET' })
  await request(401, { authorization: '' })
  await request(400, { raw: '{' })
  await request(413, { raw: ' '.repeat(12289) })
  for (const body of [null, [], {}, { action: 'invalid' }, ...[{ displayName: '123' }, { avatarKey: '' }, { avatarKey: 'unknown' }, { avatarKey: null }, { avatarKey: 42 }, { avatarKey: ' owl' }, { displayName: '\u202eAisha' }, { email: 'bad email' }, { password: 'Password123456' }, { classIds: [] }, { classIds: ['bad'] }, { classIds: [classId, classId.toUpperCase()] }, { classIds: Array(101).fill(classId) }].map((change) => ({ ...payload, ...change }))]) {
    await request(400, { body })
    assert.equal(calls.length, 0)
  }
  for (const current of ['invalid-session', 'anonymous', 'auth-unavailable', 'teacher', 'student', 'spoofed', 'revoked']) {
    mode = current
    await request(current === 'auth-unavailable' ? 503 : ['invalid-session', 'anonymous'].includes(current) ? 401 : 403)
    assert.equal(calls.length, 1)
    await request(current === 'auth-unavailable' ? 503 : ['invalid-session', 'anonymous'].includes(current) ? 401 : 403, { body: { action: 'classes' } })
    assert.equal(calls.length, 1)
  }
  mode = 'ok'
  assert.deepEqual(await request(200, { body: { ...payload, role: 'super_admin', actorId: 'attacker' } }), { ok: true })
  assert.equal(calls.length, 4)
  assert.deepEqual(await request(200, { body: { action: 'classes' } }), { classes: [{ id: classId, name: 'Class A', avatar_key: 'orbit' }], supportsTeacherAvatar: true })
  for (const avatarKey of avatarKeys) {
    assert.deepEqual(await request(200, { body: { ...payload, action: 'create-with-avatar', avatarKey } }), { ok: true })
    assert.equal(calls.filter((call) => call.path.endsWith('/teacher_provisioning_avatar_ready')).length, 1)
  }
  await request(400, { body: { ...payload, action: 'create-with-avatar' } })
  assert.equal(calls.length, 0)
  // Prior clients can keep the old create action, with or without an optional avatar.
  await request(200, { body: { ...payload, avatarKey: 'owl' } })
  mode = 'no-emblem-column'
  const plain = await request(200, { body: { action: 'classes' } })
  assert.equal(plain.classes.length, 101)
  assert.ok(plain.classes.every(row => !('avatar_key' in row)))
  assert.equal(calls.length, 5)
  for (const state of ['avatar-migration-missing', 'trigger-disabled']) {
    mode = state
    const list = await request(200, { body: { action: 'classes' } })
    assert.deepEqual(list, { classes: [{ id: classId, name: 'Class A', avatar_key: 'orbit' }], supportsTeacherAvatar: false })
    await request(503, { body: { ...payload, action: 'create-with-avatar', avatarKey: 'dot' } })
    assert.ok(calls.every(call => call.path !== '/auth/v1/admin/users'))
    if (state === 'avatar-migration-missing') await request(200)
  }
  mode = 'migration-missing'
  await request(503, { body: { ...payload, avatarKey: 'dot' } })
  assert.equal(calls.some((call) => call.path === '/auth/v1/admin/users'), false)
  mode = 'pagination'
  assert.equal((await request(200, { body: { action: 'classes' } })).classes.length, 101)
  assert.equal(calls.length, 4)
  for (const [current, status] of [['existing', 409], ['weak-password', 400], ['missing-class', 400], ['classes-unavailable', 503], ['trigger-failed', 503], ['lost-response', 503], ['missing-user', 503], ['migration-missing', 503], ['trigger-disabled', 503]]) {
    mode = current
    await request(status)
    assert.equal(calls.some((call) => ['DELETE', 'PUT', 'PATCH'].includes(call.method)), false)
    assert.equal(calls.filter((call) => call.path === '/auth/v1/admin/users').length, ['missing-class', 'classes-unavailable', 'migration-missing', 'trigger-disabled'].includes(current) ? 0 : 1)
  }
  mode = 'ok'
  delete env.SUPABASE_SECRET_KEY
  await request(503)
  assert.equal(calls.length, 1)
})
