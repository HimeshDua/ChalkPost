import nodemailer from 'nodemailer'
import { createHash } from 'node:crypto'
import type { Message } from './delivery.ts'

export async function sendWithGmail(message: Message, user: string, password: string, hookId: string, createTransport = nodemailer.createTransport, deadlineMs = 3500) {
  const transport = createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user, pass: password },
    connectionTimeout: Math.min(deadlineMs, 8000), greetingTimeout: Math.min(deadlineMs, 8000), socketTimeout: Math.min(deadlineMs, 12000),
    logger: false, debug: false,
  })
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); transport.close(); reject(new Error('SMTP deadline exceeded')) }, deadlineMs)
    })
    const result = await Promise.race([transport.sendMail({
      signal: controller.signal,
      from: { name: 'ChalkPost', address: user }, to: message.to,
      subject: message.subject, text: message.text,
      messageId: '<' + createHash('sha256').update(hookId).digest('hex') + '@chalkpost.app>',
    }), deadline])
    if (!result.accepted?.some((address: string) => address.toLowerCase() === message.to.toLowerCase())) {
      throw new Error('Recipient was not accepted')
    }
  } finally {
    clearTimeout(timer)
    transport.close()
  }
}

// Auth must commit the recovery token before its five-second webhook deadline.
// Only defer delivery after signature, membership and message validation.
export function gmailSender(waitUntil: (task: Promise<void>) => void, send = sendWithGmail) {
  return async (message: Message, user: string, password: string, id: string, recovery: boolean) => {
    if (!recovery) return send(message, user, password, id)
    const deliver = async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await send(message, user, password, id, undefined, 25000)
          console.info('Recovery SMTP accepted')
          return
        } catch (error) {
          // Retry transient failures once with the same code and Message-ID.
          // Never log provider errors, which may include credentials or content.
          const status = Number((error as { responseCode?: number } | null)?.responseCode)
          if (status >= 500 || attempt === 1) break
          await new Promise(resolve => setTimeout(resolve, 500))
        }
      }
      console.error('Recovery SMTP failed')
    }
    waitUntil(deliver())
  }
}
