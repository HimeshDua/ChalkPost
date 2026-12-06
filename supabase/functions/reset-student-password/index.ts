import { passwordProblem } from '../_shared/password.ts'
import { boundedJson, PublicError } from '../_shared/bounded-json.ts'
import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const auth = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }

function apiKey(keySetName: string, currentKeyName: string, legacyKeyName: string) {
  const keySet = Deno.env.get(keySetName)
  if (keySet) {
    const keys: unknown = JSON.parse(keySet)
    if (typeof keys === 'object' && keys !== null && 'default' in keys &&
      typeof keys.default === 'string' && keys.default) {
      return keys.default
    }
  }
  return Deno.env.get(currentKeyName) || Deno.env.get(legacyKeyName)
}

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { status, headers })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') {
    return Response.json({ error: 'Use POST for password resets.' }, {
      status: 405,
      headers: { ...headers, Allow: 'POST, OPTIONS' },
    })
  }

  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) return errorResponse('Sign in to reset a student password.', 401)

  let body: unknown
  try {
    body = await boundedJson(request, 4096)
  } catch (error) {
    return errorResponse('Send valid password details within the size limit.', error instanceof PublicError ? error.status : 400)
  }
  if (typeof body !== 'object' || body === null ||
    !('classId' in body) || typeof body.classId !== 'string' || !uuid.test(body.classId) ||
    !('studentId' in body) || typeof body.studentId !== 'string' || !uuid.test(body.studentId)) {
    return errorResponse('Choose a class and student.', 400)
  }
  if (!('password' in body) || typeof body.password !== 'string') return errorResponse('Enter a new password.', 400)
  const problem = passwordProblem(body.password)
  if (problem) return errorResponse(problem, 400)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY')
    if (!url || !publicKey) return errorResponse('Password resets are unavailable.', 500)

    const caller = createClient(url, publicKey, {
      auth,
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const { data: { user }, error: userError } = await caller.auth.getUser(token)
    if (isAuthRetryableFetchError(userError) || userError?.status === 429) {
      return errorResponse('Could not verify your session. Try again.', 503)
    }
    if (userError || !user || user.is_anonymous) {
      return errorResponse('Sign in to reset a student password.', 401)
    }

    const { data: canReset, error: accessError } = await caller.rpc('can_reset_class_student_password', {
      p_class_id: body.classId,
      p_student_id: body.studentId,
    })
    if (accessError) return errorResponse('Could not verify permission to reset this password.', 500)
    if (canReset !== true) return errorResponse('You cannot reset this student’s password.', 403)

    const secretKey = apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY')
    if (!secretKey) return errorResponse('Password resets are unavailable.', 500)

    const admin = createClient(url, secretKey, { auth })
    const { data: matches, error: checkError } = await admin.rpc('student_password_matches', {
      p_student_id: body.studentId,
      p_candidate: body.password,
    })
    if (checkError || typeof matches !== 'boolean') {
      return errorResponse('Could not verify the new password. Try again.', 503)
    }
    const reuseMessage = 'Choose a password different from the student’s current password.'
    if (matches) return errorResponse(reuseMessage, 400)

    const { error: resetError } = await admin.auth.admin.updateUserById(body.studentId, {
      password: body.password,
    })
    if (resetError?.code === 'same_password') return errorResponse(reuseMessage, 400)
    if (resetError?.code === 'weak_password') {
      return errorResponse('The password does not meet the site’s password requirements.', 400)
    }
    if (resetError) return errorResponse('Could not reset the student’s password.', 500)

    return Response.json({ ok: true }, { headers })
  } catch {
    return errorResponse('Could not reset the student’s password.', 500)
  }
})
