import assert from 'node:assert/strict'
import { sendWithGmail, gmailSender } from '../supabase/functions/chalkpost-auth-email/smtp.ts'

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
  assert.equal(options.socketTimeout, 3500)
  assert.deepEqual(sent.from, { name: 'ChalkPost', address: 'sender@gmail.com' })
  assert.equal(sent.to, message.to)
  assert.match(sent.messageId, /^<[a-f0-9]{64}@chalkpost\.app>$/)
  assert.equal(closed, 1)
  await assert.rejects(sendWithGmail(message, 'sender@gmail.com', 'password', 'hook-id', () => ({
    sendMail: async () => { throw Error('network') }, close: () => { closed++ },
  })))
  assert.equal(closed, 2)
})

Deno.test('Synchronous SMTP stays below the Auth hook deadline', async () => {
  let closed = 0
  const started = Date.now()
  await assert.rejects(sendWithGmail({ to: 'teacher@example.test', subject: 'Code', text: '12345678' }, 'sender@gmail.com', 'password', 'hook-id', () => ({
    sendMail: () => new Promise(() => {}), close: () => { closed++ },
  })), /deadline/)
  assert.ok(Date.now() - started < 4500)
  assert.ok(closed > 0)
})

Deno.test('recovery returns while SMTP is pending and observes late failures', async () => {
  let task, finish
  const pending = new Promise((_, reject) => { finish = reject })
  const send = gmailSender(work => { task = work }, () => pending)
  await send({}, '', '', '', true)
  assert.ok(task instanceof Promise)
  finish(Error('private provider detail'))
  await task
  await assert.rejects(send({}, '', '', '', false))
})

Deno.test('transient delivery retries the same message once, permanent rejection stops', async () => {
  for (const status of [421, 535]) {
    const calls = []
    let task
    const send = gmailSender(work => { task = work }, async (...args) => {
      calls.push(args)
      if (calls.length === 1) throw Object.assign(Error('SMTP'), { responseCode: status })
    })
    await send({}, '', '', 'same-id', true)
    await task
    assert.equal(calls.length, status === 421 ? 2 : 1)
    if (calls.length === 2) assert.deepEqual(calls[0], calls[1])
  }
})
