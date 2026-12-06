import { handle } from './hook.ts'
import { gmailSender } from './smtp.ts'

declare const EdgeRuntime: { waitUntil(task: Promise<void>): void }
const send = gmailSender(task => EdgeRuntime.waitUntil(task))

Deno.serve((request) => handle(request, (key) => Deno.env.get(key), fetch, send))
