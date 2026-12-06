import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

test('resetting a student password requires a verified caller and password reset permission', async (t) => {
  const classId = '11111111-1111-1111-1111-111111111111'
  const studentId = '22222222-2222-2222-2222-222222222222'
  const teacherId = '33333333-3333-3333-3333-333333333333'
  const password = ' sample river!42 '
  const payload = { classId, studentId, password }
  const publicKey = 'sb_publishable_fixture'
  const secretKey = 'sb_secret_fixture'
  const bearer = 'Bearer teacher-token'
  const env = {
    SUPABASE_URL: 'https://example.test',
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: publicKey }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: secretKey }),
  }
  const adminPath = '/auth/v1/admin/users/' + studentId
  const authPath = '/auth/v1/user'
  const rpcPath = '/rest/v1/rpc/can_reset_class_student_password'
  const checkPath = '/rest/v1/rpc/student_password_matches'
  const endpoints = {
    [checkPath]: () => Response.json(false),
    [authPath]: () => Response.json({ id: teacherId, is_anonymous: false }),
    [rpcPath]: () => Response.json(true),
    [adminPath]: () => Response.json({ id: studentId }),
  }
  let handle
  let calls = []
  const originalDeno = globalThis.Deno
  globalThis.Deno = { env: { get: (name) => env[name] }, serve: (handler) => { handle = handler } }
  t.after(() => { globalThis.Deno = originalDeno })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname
    calls.push({
      method: request.method,
      path,
      authorization: request.headers.get('authorization'),
      key: request.headers.get('apikey'),
      body: request.body ? await request.json() : undefined,
    })
    assert.ok(endpoints[path], 'Unexpected upstream path: ' + path)
    return endpoints[path]()
  })

  // Load the same pinned npm package through Node to exercise the deployed handler.
  const hook = registerHooks({
    resolve: (specifier, context, next) => next(
      specifier.replace(/^npm:@supabase\/supabase-js@2\.120\.0(?=\/|$)/, '@supabase/supabase-js'),
      context,
    ),
  })
  try {
    await import('./index.ts')
  } finally {
    hook.deregister()
  }

  async function request({ status, method = 'POST', authorization = bearer, body = payload, paths = [] }) {
    calls = []
    const response = await handle(new Request('https://example.test/functions/v1/reset-student-password', {
      method,
      headers: authorization ? { authorization } : {},
      body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    }))
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(response.headers.get('access-control-allow-headers'), /authorization/)
    assert.deepEqual(calls.map((call) => call.path), paths)
    if (status === 204) return
    const result = await response.json()
    if (status === 200) assert.deepEqual(result, { ok: true })
    else assert.deepEqual(Object.keys(result), ['error'])
    const responseText = JSON.stringify(result)
    assert.equal(responseText.includes(password), false)
    assert.equal(responseText.includes(secretKey), false)
    return result
  }

  await request({ status: 204, method: 'OPTIONS', authorization: '' })
  await request({ status: 405, method: 'GET' })
  await request({ status: 401, authorization: '' })
  await request({ status: 400, body: '{' })
  await request({ status: 400, body: { ...payload, studentId: 'invalid' } })
  await request({ status: 400, body: { ...payload, password: 'Password123456!' } })
  await request({ status: 400, body: { ...payload, password: 'a'.repeat(7) } })
  await request({ status: 400, body: { ...payload, password: '\u00e9'.repeat(37) } })

  const authenticated = endpoints[authPath]
  endpoints[authPath] = () => Response.json({ error_code: 'bad_jwt' }, { status: 401 })
  await request({ status: 401, paths: [authPath] })
  endpoints[authPath] = () => Response.json({ id: teacherId, is_anonymous: true })
  await request({ status: 401, paths: [authPath] })
  endpoints[authPath] = authenticated

  const authorized = endpoints[rpcPath]
  endpoints[rpcPath] = () => Response.json(false)
  await request({ status: 403, paths: [authPath, rpcPath] })
  endpoints[rpcPath] = () => Response.json('true')
  await request({ status: 403, paths: [authPath, rpcPath] })
  endpoints[rpcPath] = () => Response.json({ message: 'SQL error' }, { status: 400 })
  await request({ status: 500, paths: [authPath, rpcPath] })
  endpoints[rpcPath] = authorized

  const checked = [authPath, rpcPath, checkPath]
  endpoints[checkPath] = () => Response.json(true)
  const reused = await request({ status: 400, paths: checked })
  assert.match(reused.error, /different from the student’s current password/)
  endpoints[checkPath] = () => Response.json(null)
  await request({ status: 503, paths: checked })
  endpoints[checkPath] = () => Response.json({ message: 'unavailable' }, { status: 500 })
  await request({ status: 503, paths: checked })
  endpoints[checkPath] = () => Response.json(false)

  const paths = [...checked, adminPath]
  const updated = endpoints[adminPath]
  endpoints[adminPath] = () => Response.json({
    error_code: 'weak_password',
    msg: secretKey + password,
  }, { status: 422 })
  await request({ status: 400, paths })
  endpoints[adminPath] = updated

  await request({ status: 200, body: { ...payload, username: 'ignored' }, paths })
  assert.deepEqual(calls, [
    { method: 'GET', path: authPath, authorization: bearer, key: publicKey, body: undefined },
    {
      method: 'POST',
      path: rpcPath,
      authorization: bearer,
      key: publicKey,
      body: { p_class_id: classId, p_student_id: studentId },
    },
    {
      method: 'POST',
      path: checkPath,
      authorization: 'Bearer ' + secretKey,
      key: secretKey,
      body: { p_student_id: studentId, p_candidate: password },
    },
    {
      method: 'PUT',
      path: adminPath,
      authorization: 'Bearer ' + secretKey,
      key: secretKey,
      body: { password },
    },
  ])

  delete env.SUPABASE_PUBLISHABLE_KEYS
  delete env.SUPABASE_SECRET_KEYS
  env.SUPABASE_ANON_KEY = 'legacy-anon-fixture'
  env.SUPABASE_SERVICE_ROLE_KEY = 'legacy-admin-fixture'
  await request({ status: 200, paths })
  assert.equal(calls[0].key, env.SUPABASE_ANON_KEY)
  assert.equal(calls[2].key, env.SUPABASE_SERVICE_ROLE_KEY)
})

