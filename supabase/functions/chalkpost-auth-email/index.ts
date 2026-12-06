import { handle } from './hook.ts'
import { sendWithGmail } from './smtp.ts'

Deno.serve((request) => handle(request, (key) => Deno.env.get(key), fetch, sendWithGmail))
