import assert from 'node:assert/strict'
import { sendWithGmail } from '../supabase/functions/chalkpost-auth-email/smtp.ts'

Deno.test('Gmail uses implicit TLS, a fixed sender and bounded timeouts, and closes the transport', async () => {
  let options, sent, closed = 0
  const message = { to: 'teacher@example.test', subject: 'Code', text: '12345678' }
  const factory = opts => {
    options = opts
    return { sendMail: async mail => { sent = mail; return { accepted: [message.to] } }, close: () => { closed++ } }
  }
  await sendWithGmail(message, 'sender@gmail.com', 'password', 'hook-id', factory)
  assert.equal(options.host, 'smtp.gmail.com')
  assert.equal(options.port, 465)
  assert.equal(options.secure, true)
  assert.equal(options.logger, false)
  assert.equal(options.debug, false)
  assert.equal(options.socketTimeout, 2000)
  assert.deepEqual(sent.from, { name: 'ChalkPost', address: 'sender@gmail.com' })
  assert.equal(sent.to, message.to)
  assert.match(sent.messageId, /^<[a-f0-9]{64}@chalkpost\.app>$/)
  assert.equal(closed, 1)
  await assert.rejects(sendWithGmail(message, 'sender@gmail.com', 'password', 'hook-id', () => ({
    sendMail: async () => { throw Error('network') }, close: () => { closed++ },
  })))
  assert.equal(closed, 2)
})

Deno.test('SMTP has a total deadline below the Auth hook deadline', async () => {
  let closed = 0
  const started = Date.now()
  await assert.rejects(sendWithGmail({ to: 'teacher@example.test', subject: 'Code', text: '12345678' }, 'sender@gmail.com', 'password', 'hook-id', () => ({
    sendMail: () => new Promise(() => {}), close: () => { closed++ },
  })), /deadline/)
  assert.ok(Date.now() - started < 4500)
  assert.ok(closed > 0)
})
