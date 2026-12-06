import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'
import { passwordProblem } from '../_shared/password.ts'
import { boundedJson, PublicError } from '../_shared/bounded-json.ts'

const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const auth = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const errorResponse = (error: string, status: number) =>
  Response.json({ error }, { status, headers })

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
  if (request.method !== 'POST') return errorResponse('Use POST to add a student.', 405)
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) return errorResponse('Sign in to add a student.', 401)
  let parsedBody: unknown
  try {
    parsedBody = await boundedJson(request, 4096)
  } catch (error) {
    return errorResponse('Enter student details within the size limit.', error instanceof PublicError ? error.status : 400)
  }
  if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody))
    return errorResponse('Enter the student details.', 400)
  const body = parsedBody as Record<string, unknown>
  const { classId, password } = body
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (typeof classId !== 'string' || !uuid.test(classId))
    return errorResponse('Choose a class.', 400)
  if (
    !name ||
    name.length > 80 ||
    !/\p{L}/u.test(name) ||
    /[\p{Cc}\u202A-\u202E\u2066-\u2069<>]/u.test(name)
  ) {
    return errorResponse('Enter a name of up to 80 characters, including at least one letter.', 400)
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return errorResponse('Enter a valid email address.', 400)
  if (typeof password !== 'string') return errorResponse('Enter a password.', 400)
  const problem = passwordProblem(password)
  if (problem) return errorResponse(problem, 400)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = apiKey(
      'SUPABASE_PUBLISHABLE_KEYS',
      'SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_ANON_KEY',
    )
    if (!url || !publicKey) return errorResponse('Student enrollment is unavailable.', 503)
    const caller = createClient(url, publicKey, {
      auth,
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const {
      data: { user },
      error,
    } = await caller.auth.getUser(token)
    if (isAuthRetryableFetchError(error) || error?.status === 429)
      return errorResponse('Could not verify your session. Try again.', 503)
    if (error || !user || user.is_anonymous) return errorResponse('Sign in to add a student.', 401)
    const permission = await caller
      .from('memberships')
      .select('role')
      .eq('class_id', classId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (permission.error)
      return errorResponse('Could not verify your class access. Try again.', 503)
    if (permission.data?.role !== 'teacher')
      return errorResponse('You can only add students to a class you teach.', 403)

    const secret = apiKey(
      'SUPABASE_SECRET_KEYS',
      'SUPABASE_SECRET_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
    )
    if (!secret) return errorResponse('Student enrollment is unavailable.', 503)
    const admin = createClient(url, secret, { auth })
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (created.error) {
      if (
        ['email_exists', 'user_already_exists', 'email_address_not_authorized'].includes(
          created.error.code ?? '',
        )
      ) {
        return errorResponse(
          'This email cannot be used for a new student. No existing account was changed.',
          409,
        )
      }
      if (created.error.code === 'weak_password')
        return errorResponse('Choose a less predictable password.', 400)
      return errorResponse(
        'Could not create the account. Check the class roster before trying again.',
        503,
      )
    }
    const studentId = created.data.user?.id
    if (!studentId)
      return errorResponse('Could not confirm account creation. Contact the app owner.', 503)
    const enrollment = await admin.rpc('enroll_new_student', {
      p_teacher_id: user.id,
      p_class_id: classId,
      p_student_id: studentId,
      p_display_name: name,
    })
    if (!enrollment.error) return Response.json({ ok: true, studentId }, { headers })

    // A lost response can follow a successful commit. Never delete on an uncertain result.
    const memberships = await admin
      .from('memberships')
      .select('class_id,role')
      .eq('user_id', studentId)
    if (
      !memberships.error &&
      memberships.data?.some((row) => row.class_id === classId && row.role === 'student')
    ) {
      return Response.json({ ok: true, studentId }, { headers })
    }
    return errorResponse(
      'The account was created, but enrollment could not be confirmed. Contact the app owner before retrying.',
      503,
    )
  } catch {
    return errorResponse(
      'Enrollment could not be confirmed. Check the class roster before trying again.',
      503,
    )
  }
})
