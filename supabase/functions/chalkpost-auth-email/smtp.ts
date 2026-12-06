import nodemailer from 'nodemailer'
import { createHash } from 'node:crypto'
import type { Message } from './delivery.ts'

export async function sendWithGmail(message: Message, user: string, password: string, hookId: string, createTransport = nodemailer.createTransport) {
  const transport = createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user, pass: password },
    connectionTimeout: 1500, greetingTimeout: 1500, socketTimeout: 2000,
    logger: false, debug: false,
  })
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); transport.close(); reject(new Error('SMTP deadline exceeded')) }, 3500)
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
