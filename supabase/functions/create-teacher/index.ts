import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'
import { boundedJson, PublicError } from '../_shared/bounded-json.ts'
import { passwordProblem } from '../_shared/password.ts'
import { isSuperAdmin } from '../_shared/super-admin.ts'

const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const auth = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
const teacherAvatars = new Set(['owl', 'fox', 'cat', 'frog', 'panda', 'axolotl', 'bunny', 'tiger', 'bear', 'penguin', 'koala', 'dot'])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const errorResponse = (error: string, status: number) => Response.json({ error }, { status, headers })

type CreateTeacher = {
  action: 'create'
  email: string
  password: string
  displayName: string
  classIds: string[]
  avatarKey?: string
}

function parseBody(value: unknown): CreateTeacher | { action: 'classes' } {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('action' in value))
    throw new PublicError('Choose an administration action.', 400)
  if (value.action === 'classes') return { action: 'classes' }
  if (value.action !== 'create' && value.action !== 'create-with-avatar') throw new PublicError('Choose an administration action.', 400)
  const email = 'email' in value && typeof value.email === 'string' ? value.email.trim().toLowerCase() : ''
  const displayName = 'displayName' in value && typeof value.displayName === 'string' ? value.displayName.trim() : ''
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new PublicError('Enter a valid email address.', 400)
  if (!displayName || displayName.length > 80 || !/\p{L}/u.test(displayName) || /[\p{Cc}\u202A-\u202E\u2066-\u2069<>]/u.test(displayName))
    throw new PublicError('Enter a name of up to 80 characters, including at least one letter.', 400)
  if (!('password' in value) || typeof value.password !== 'string')
    throw new PublicError('Enter a password.', 400)
  const problem = passwordProblem(value.password)
  if (problem) throw new PublicError(problem, 400)
  if (!('classIds' in value) || !Array.isArray(value.classIds) || value.classIds.length < 1 || value.classIds.length > 100)
    throw new PublicError('Choose between 1 and 100 classes.', 400)
  if (value.action === 'create-with-avatar' && !('avatarKey' in value))
    throw new PublicError('Choose one of the available avatars.', 400)
  if ('avatarKey' in value && (typeof value.avatarKey !== 'string' || !teacherAvatars.has(value.avatarKey)))
    throw new PublicError('Choose one of the available avatars.', 400)
  const classIds: string[] = []
  for (const id of value.classIds) {
    if (typeof id !== 'string' || !uuid.test(id)) throw new PublicError('Choose valid classes.', 400)
    classIds.push(id.toLowerCase())
  }
  if (new Set(classIds).size !== classIds.length) throw new PublicError('Choose each class once.', 400)
  return { action: 'create', email, password: value.password, displayName, classIds, ...('avatarKey' in value && typeof value.avatarKey === 'string' ? { avatarKey: value.avatarKey } : {}) }
}

function apiKey(setName: string, name: string, legacy: string) {
  const value = Deno.env.get(setName)
  if (value) {
    const keys: unknown = JSON.parse(value)
    if (keys && typeof keys === 'object' && 'default' in keys && typeof keys.default === 'string')
      return keys.default
  }
  return Deno.env.get(name) || Deno.env.get(legacy)
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return errorResponse('Use POST to manage teachers.', 405)
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) return errorResponse('Sign in to manage teachers.', 401)
  try {
    const body = parseBody(await boundedJson(request, 12288))
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY')
    if (!url || !publicKey) return errorResponse('Teacher administration is unavailable.', 503)
    const caller = createClient(url, publicKey, {
      auth,
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    // Fetch the current Auth record, rather than trusting stale JWT role claims.
    const { data: { user }, error } = await caller.auth.getUser(token)
    if (isAuthRetryableFetchError(error) || error?.status === 429)
      return errorResponse('Could not verify your session. Try again.', 503)
    if (error || !user || user.is_anonymous) return errorResponse('Sign in to manage teachers.', 401)
    if (!isSuperAdmin(user)) return errorResponse('Only a super admin can manage teachers.', 403)
    const secret = apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY')
    if (!secret) return errorResponse('Teacher administration is unavailable.', 503)
    const admin = createClient(url, secret, { auth })
    if (body.action === 'classes') {
      const classes: { id: string; name: string; avatar_key?: string | null }[] = []
      let includeEmblems = true
      // Page explicitly so PostgREST's row cap cannot silently hide classes.
      for (let offset = 0; ; offset += 100) {
        const page = () => {
          const table = admin.from('classes')
          const query = includeEmblems ? table.select('id,name,avatar_key') : table.select('id,name')
          return query.order('id').range(offset, offset + 99)
        }
        let result = await page()
        // Some installations use only ID-derived emblems and have no saved-emblem column.
        if (includeEmblems && result.error?.code === '42703') {
          includeEmblems = false
          result = await page()
        }
        if (result.error) return errorResponse('Could not load classes. Try again.', 503)
        classes.push(...(result.data ?? []))
        if (!result.data || result.data.length < 100) break
      }
      classes.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      const avatarGate = await admin.rpc('teacher_provisioning_avatar_ready')
      return Response.json({ classes, supportsTeacherAvatar: !avatarGate.error && avatarGate.data === true }, { headers })
    }
    const selected = await admin.from('classes').select('id').in('id', body.classIds)
    if (selected.error) return errorResponse('Could not verify the selected classes. Try again.', 503)
    if (selected.data?.length !== body.classIds.length)
      return errorResponse('One or more selected classes no longer exists. Reload classes.', 400)
    const readiness = await admin.rpc(body.avatarKey === undefined ? 'teacher_provisioning_ready' : 'teacher_provisioning_avatar_ready')
    if (readiness.error || readiness.data !== true)
      return errorResponse('Teacher provisioning is unavailable. Contact the app owner.', 503)
    const created = await admin.auth.admin.createUser({
      email: body.email,
      password: body.password,
      email_confirm: true,
      app_metadata: {
        chalkpost_teacher_provision: { actor_id: user.id, display_name: body.displayName, class_ids: body.classIds, ...(body.avatarKey === undefined ? {} : { avatar_key: body.avatarKey }) },
      },
    })
    if (created.error) {
      if (['email_exists', 'user_already_exists', 'email_address_not_authorized'].includes(created.error.code ?? ''))
        return errorResponse('This email cannot be used for a new teacher. No existing account was changed.', 409)
      if (created.error.code === 'weak_password') return errorResponse('Choose a less predictable password.', 400)
      return errorResponse('Teacher creation could not be confirmed. Contact the app owner before retrying.', 503)
    }
    if (!created.data.user?.id)
      return errorResponse('Teacher creation could not be confirmed. Contact the app owner before retrying.', 503)
    // The auth.users trigger creates all memberships/profile in this same transaction.
    return Response.json({ ok: true }, { headers })
  } catch (error) {
    if (error instanceof PublicError) return errorResponse(error.message, error.status)
    if (error instanceof SyntaxError) return errorResponse('Enter valid teacher details.', 400)
    return errorResponse('Teacher administration could not be confirmed. Contact the app owner before retrying.', 503)
  }
})
