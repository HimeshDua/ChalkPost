import assert from 'node:assert/strict'
import test from 'node:test'
import { deliverEmail } from '../supabase/functions/chalkpost-auth-email/delivery.ts'

const id = '16f5aedc-4211-4aff-84ce-cc941891b794'
const hookId = 'msg_test_event'
const to = 'teacher@example.test'
const code = '00123456'
const env = (key) => ({
  SUPABASE_URL: 'https://chalkpost.example.test',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_fixture' }),
  RESEND_API_KEY: 'resend-fixture',
  CHALKPOST_AUTH_EMAIL_FROM: 'ChalkPost <auth@example.test>',
})[key]

function event(action, data = {}) {
  return {
    user: { id, email: to, user_metadata: { role: 'teacher', email: 'other@example.test' } },
    email_data: { email_action_type: action, token: code, token_hash: 'invite-hash', redirect_to: 'https://untrusted.test', ...data },
  }
}

function run(input, { members = [{ user_id: id }], sendStatus = 200 } = {}) {
  const messages = []
  let queries = 0
  const fetcher = async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.hostname === 'chalkpost.example.test') {
      ++queries
      assert.equal(url.pathname, '/rest/v1/memberships')
      assert.deepEqual(Object.fromEntries(url.searchParams), { select: 'user_id', user_id: 'eq.' + id, role: 'eq.teacher', limit: '1' })
      assert.equal(req.headers.get('apikey'), 'sb_secret_fixture')
      assert.equal(req.headers.get('accept-profile'), 'public')
      assert.equal(req.headers.has('authorization'), false)
      return members instanceof Response ? members : Response.json(members)
    }
    assert.equal(req.url, 'https://api.resend.com/emails')
    assert.equal(req.method, 'POST')
    assert.equal(req.headers.get('authorization'), 'Bearer resend-fixture')
    assert.equal(req.headers.get('Idempotency-Key'), hookId)
    assert.equal(req.redirect, 'error')
    messages.push(await req.json())
    return new Response('private provider details', { status: sendStatus })
  }
  return deliverEmail(input, hookId, env, fetcher).then(async response => ({
    status: response.status, body: await response.json(), queries, messages,
  }))
}

test('recovery sends a teacher code and silently skips accounts without teacher membership', async () => {
  const teacher = await run(event('recovery'))
  assert.equal(teacher.status, 200)
  assert.deepEqual(teacher.body, {})
  assert.equal(teacher.queries, 1)
  assert.equal(teacher.messages.length, 1)
  assert.deepEqual(teacher.messages[0].to, [to])
  assert.equal(teacher.messages[0].from, env('CHALKPOST_AUTH_EMAIL_FROM'))
  assert.ok(teacher.messages[0].text.includes(code))
  assert.doesNotMatch(teacher.messages[0].text, /https?:|invite-hash/)
  assert.deepEqual(await run(event('recovery'), { members: [] }), {
    status: 200, body: {}, queries: 1, messages: [],
  })
})

for (const action of ['magiclink', 'email']) {
  test(action + ' never sends a passwordless sign-in email to any account', async () => {
    for (const members of [[], [{ user_id: id }]]) {
      assert.deepEqual(await run(event(action), { members }), {
        status: 200, body: {}, queries: 0, messages: [],
      })
    }
  })
}

test('lookup and delivery faults do not masquerade as success or leak provider details', async () => {
  for (const members of [new Response('database details', { status: 502 }), null, [{}]]) {
    const result = await run(event('recovery'), { members })
    assert.equal(result.status, 503)
    assert.deepEqual(result.messages, [])
    assert.equal(result.body.error.http_code, 503)
  }
  const result = await run(event('recovery'), { sendStatus: 502 })
  assert.equal(result.status, 503)
  assert.doesNotMatch(JSON.stringify(result.body), /private provider details|00123456|resend-fixture|example.test/)
})

test('dashboard invitations only link to the configured Supabase project', async () => {
  const result = await run(event('invite', { site_url: 'https://untrusted.test' }))
  assert.equal(result.queries, 0)
  assert.equal(result.status, 200)
  assert.deepEqual(result.messages[0].to, [to])
  const url = new URL(result.messages[0].text.split('\n\n')[1])
  assert.equal(url.origin + url.pathname, env('SUPABASE_URL') + '/auth/v1/verify')
  assert.deepEqual(Object.fromEntries(url.searchParams), { type: 'invite', token: 'invite-hash' })
})

test('account notices are delivered without a membership check or code', async () => {
  for (const name of ['password_changed', 'email_changed', 'phone_changed', 'identity_linked', 'identity_unlinked', 'mfa_factor_enrolled', 'mfa_factor_unenrolled']) {
    const result = await run(event(name + '_notification', { old_email: 'previous@example.test' }))
    assert.equal(result.queries, 0)
    assert.equal(result.status, 200)
    assert.deepEqual(result.messages[0].to, [name === 'email_changed' ? 'previous@example.test' : to])
    assert.ok(!result.messages[0].text.includes(code))
  }
  assert.equal((await run(event('email_changed_notification'))).status, 400)
  const reauth = await run(event('reauthentication'))
  assert.equal(reauth.queries, 0)
  assert.ok(reauth.messages[0].text.includes(code))
})

test('invalid codes and unsupported flows fail explicitly before delivery', async () => {
  for (const input of [event('signup'), event('email_change'), event('unexpected'), event('recovery', { token: '' }), {}, null]) {
    const result = await run(input)
    assert.equal(result.status, 400)
    assert.deepEqual(result.messages, [])
  }
})


test('Gmail sends only after teacher eligibility and never falls back on failure', async () => {
  const calls = []
  const gmailEnv = name => ({ GMAIL_SMTP_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })[name] ?? env(name)
  const members = async () => Response.json([{ user_id: id }])
  const smtp = async (...args) => { calls.push(args) }
  assert.equal((await deliverEmail(event('recovery'), hookId, gmailEnv, members, smtp)).status, 200)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0].to, to)
  assert.ok(calls[0][0].text.includes(code))
  assert.deepEqual(calls[0].slice(1), ['sender@gmail.com', 'abcdefghijklmnop', hookId, true])
  assert.equal((await deliverEmail(event('recovery'), hookId, gmailEnv, async () => Response.json([]), smtp)).status, 200)
  assert.equal(calls.length, 1)
  const failed = await deliverEmail(event('recovery'), hookId, gmailEnv, members, async () => { throw Error('secret smtp response') })
  assert.equal(failed.status, 503)
  assert.doesNotMatch(await failed.text(), /secret smtp response/)
  assert.equal((await deliverEmail(event('recovery'), hookId, name => name === 'GMAIL_APP_PASSWORD' ? undefined : gmailEnv(name), members, smtp)).status, 500)
  assert.equal(calls.length, 1)
})
