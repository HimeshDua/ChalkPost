import { handle } from './hook.ts'

Deno.serve((request) => handle(request, (key) => Deno.env.get(key)))
