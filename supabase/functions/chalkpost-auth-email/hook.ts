import { Webhook } from 'standardwebhooks'
import { deliverEmail, hookError, type Message } from './delivery.ts'

const bodyLimit = 256 * 1024

export async function handle(request: Request, env: (name: string) => string | undefined, fetcher = fetch, sendSmtp?: (message: Message, user: string, password: string, hookId: string, recovery: boolean) => Promise<void>) {
  if (request.method !== 'POST') return hookError(405, 'Use POST for Auth email hooks.')
  const secret = env('SEND_EMAIL_HOOK_SECRET')
  let webhook: Webhook
  try {
    if (!secret?.startsWith('v1,whsec_') || atob(secret.slice('v1,whsec_'.length)).length < 16) {
      throw new Error('Missing hook secret')
    }
    webhook = new Webhook(secret.slice('v1,'.length))
  } catch {
    return hookError(500, 'Auth email signature verification is not configured.')
  }
  const hookId = request.headers.get('webhook-id')
  if (!hookId || !request.headers.has('webhook-timestamp') || !request.headers.has('webhook-signature')) {
    return hookError(401, 'Invalid Auth hook signature.')
  }

  let length = 0
  const bounded = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      length += chunk.byteLength
      if (length > bodyLimit) throw new RangeError()
      controller.enqueue(chunk)
    },
  }))

  let event: unknown
  try {
    const bytes = await new Response(bounded).arrayBuffer()
    const payload = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    event = webhook.verify(payload, Object.fromEntries(request.headers))
  } catch {
    if (length > bodyLimit) return hookError(413, 'Auth hook payload is too large.')
    return hookError(401, 'Invalid Auth hook signature.')
  }
  return deliverEmail(event as Parameters<typeof deliverEmail>[0], hookId, env, fetcher, sendSmtp)
}
