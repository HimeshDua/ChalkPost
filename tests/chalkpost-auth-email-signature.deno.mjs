import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { handle } from '../supabase/functions/chalkpost-auth-email/hook.ts'

Deno.test('only a fresh Standard Webhooks signature over the original payload reaches the membership lookup', async () => {
  const key = 'a test fixture for signing emails'
  const secret = 'v1,whsec_' + btoa(key)
  const env = name => ({ SEND_EMAIL_HOOK_SECRET: secret, SUPABASE_URL: 'https://example.test', SUPABASE_SECRET_KEY: 'sb_secret_fixture' })[name]
  const payload = JSON.stringify({ user: { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'account@example.test' },
    email_data: { email_action_type: 'recovery', token: '123456' } }, null, 2)
  const id = 'msg_fixture'
  let queries = 0
  const fetcher = () => { queries++; return Promise.resolve(Response.json([])) }
  async function verify({ timestamp = Math.floor(Date.now() / 1000), body = payload, sig, customEnv = env } = {}) {
    const signature = sig ?? createHmac('sha256', key).update(id + '.' + timestamp + '.' + payload).digest('base64')
    return (await handle(new Request('https://example.test', {
      method: 'POST', headers: { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': 'v1,' + signature }, body,
    }), customEnv, fetcher)).status
  }
  assert.equal(await verify(), 200)
  assert.equal(queries, 1)
  const now = Math.floor(Date.now() / 1000)
  assert.equal(await verify({ timestamp: now - 301 }), 401)
  assert.equal(await verify({ timestamp: now + 601 }), 401)
  assert.equal(await verify({ body: payload + ' ' }), 401)
  assert.equal(await verify({ sig: 'invalid' }), 401)
  assert.equal(await verify({ body: 'x'.repeat(256 * 1024 + 1) }), 413)
  assert.equal(await verify({ customEnv: () => 'v1,whsec_' }), 500)
  assert.equal((await handle(new Request('https://example.test', { method: 'POST' }), env, fetcher)).status, 401)
  assert.equal(queries, 1)
})
