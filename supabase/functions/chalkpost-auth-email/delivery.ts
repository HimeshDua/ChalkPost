type Env = (key: string) => string | undefined
type HookEvent = {
  user?: { id?: string; email?: string }
  email_data?: { email_action_type?: string; token?: string; token_hash?: string; old_email?: string }
}
export type Message = { to: string; subject: string; text: string }

const notices = new Map([
  ['password_changed_notification', 'Your ChalkPost password changed'],
  ['email_changed_notification', 'Your ChalkPost email address changed'],
  ['phone_changed_notification', 'Your ChalkPost phone number changed'],
  ['identity_linked_notification', 'A sign-in method was added to your ChalkPost account'],
  ['identity_unlinked_notification', 'A sign-in method was removed from your ChalkPost account'],
  ['mfa_factor_enrolled_notification', 'A verification method was added to your ChalkPost account'],
  ['mfa_factor_unenrolled_notification', 'A verification method was removed from your ChalkPost account'],
])

export function hookError(status: number, message: string) {
  return Response.json({ error: { http_code: status, message } }, { status, headers: { 'Cache-Control': 'no-store' } })
}

function success() {
  return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })
}

async function hasTeacherMembership(id: string, env: Env, fetcher: typeof fetch) {
  const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}')
  const key = keys.default || env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  const base = env('SUPABASE_URL')
  if (!base || !key) throw new Error('Missing database configuration')
  const url = new URL('/rest/v1/memberships', base)
  url.search = new URLSearchParams({ select: 'user_id', user_id: 'eq.' + id, role: 'eq.teacher', limit: '1' }).toString()
  const headers = new Headers({ apikey: key, 'Accept-Profile': 'public' })
  if (!key.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + key)
  const result = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(1000) })
  if (!result.ok) throw new Error('Membership lookup failed')
  const rows: unknown = await result.json()
  if (!Array.isArray(rows)) throw new Error('Unexpected membership response')
  if (rows.length === 0) return false
  if (rows.length === 1 && rows[0]?.user_id === id) return true
  throw new Error('Unexpected membership response')
}

// Only call after validating the hook signature over the original body.
export async function deliverEmail(event: HookEvent, hookId: string, env: Env, fetcher = fetch, sendSmtp?: (message: Message, user: string, password: string, hookId: string, recovery: boolean) => Promise<void>) {
  const data = event?.email_data
  const id = event?.user?.id
  const action = data?.email_action_type
  if (!data || typeof action !== 'string' || typeof id !== 'string' ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    return hookError(400, 'Invalid Auth email event.')
  }
  // ChalkPost uses passwords for sign-in. Never deliver standalone sign-in codes.
  if (action === 'magiclink' || action === 'email') return success()
  const to = action === 'email_changed_notification' ? data.old_email : event.user?.email
  if (typeof to !== 'string' || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to)) return hookError(400, 'Missing or invalid Auth email recipient.')

  let message: Message
  const notice = notices.get(action)
  if (notice) {
    message = { to, subject: notice, text: notice + '. Contact your school administrator if you did not make this change.' }
  } else if (action === 'invite') {
    const base = env('SUPABASE_URL')
    if (!base) return hookError(500, 'Invitations are not configured.')
    if (!data.token_hash || typeof data.token_hash !== 'string') return hookError(400, 'Missing invitation details.')
    // Supabase will redirect to its configured Site URL. Never use a URL from user metadata or redirect_to.
    const link = new URL('/auth/v1/verify', base)
    link.search = new URLSearchParams({ type: 'invite', token: data.token_hash }).toString()
    message = { to, subject: 'You’re invited to ChalkPost', text: 'Accept your ChalkPost invitation by opening this link:\n\n' + link }
  } else if (action === 'recovery' || action === 'reauthentication') {
    if (action === 'recovery') {
      try {
        if (!await hasTeacherMembership(id, env, fetcher)) return success()
      } catch {
        return hookError(503, 'Could not check email access.')
      }
    }
    if (typeof data.token !== 'string' || !/^\d{6,10}$/.test(data.token)) return hookError(400, 'Missing or invalid verification code.')
    const purpose = action === 'recovery' ? 'reset your ChalkPost password' : 'verify your ChalkPost account'
    message = {
      to, subject: 'Your code to ' + purpose,
      text: 'Enter this code to ' + purpose + ': ' + data.token + '\n\nKeep this code private. If you did not request it, ignore this email.',
    }
  } else {
    // ChalkPost disables public signup and has no email-change workflow.
    return hookError(400, 'This Auth email action is not supported by ChalkPost.')
  }

  const smtpUser = env('GMAIL_SMTP_USER')?.trim()
  const smtpPassword = env('GMAIL_APP_PASSWORD')?.replace(/\s/g, '')
  if (smtpUser || smtpPassword) {
    if (!smtpUser || !/^[^\s@,;<>]+@gmail\.com$/i.test(smtpUser) || !smtpPassword || !sendSmtp) {
      return hookError(500, 'Auth email delivery is not configured.')
    }
    try {
      await sendSmtp(message, smtpUser, smtpPassword, hookId, action === 'recovery')
      return success()
    } catch { /* SMTP errors can contain recipients and credentials. */ }
    return hookError(503, 'Auth email delivery is temporarily unavailable.')
  }

  const key = env('RESEND_API_KEY')
  const from = env('CHALKPOST_AUTH_EMAIL_FROM')
  if (!key || !from) return hookError(500, 'Auth email delivery is not configured.')
  try {
    const sent = await fetcher('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': hookId },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
    })
    if (sent.ok) return success()
  } catch { /* Provider errors can contain sensitive request details. */ }
  return hookError(503, 'Auth email delivery is temporarily unavailable.')
}
