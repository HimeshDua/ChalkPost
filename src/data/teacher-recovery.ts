import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { passwordProblem } from '../../supabase/functions/_shared/password.ts'

type RecoveryInput = { email: string; token: string; password: string }
let attempts = 0

export async function finishTeacherRecovery(
  { email, token, password }: RecoveryInput,
  url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
): Promise<void> {
  const problem = passwordProblem(password)
  if (problem) throw new Error(problem)
  const invalid = 'The code is invalid or has expired. Request a new code and try again.'
  if (!/^\d{6,10}$/.test(token)) throw new Error(invalid)
  if (!url || !key) throw new Error('Password recovery is unavailable.')

  // Keep the recovery session out of the app shell, even when the verification succeeds.
  const client = createClient<Database>(url, key, {
    auth: {
      storageKey: `chalkpost-recovery-${++attempts}`,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
  let verified = false
  try {
    const { data, error } = await client.auth.verifyOtp({ email: email.trim(), token, type: 'recovery' })
    if (error?.status === 429) throw new Error('Too many attempts. Wait before trying again.')
    if (error || !data.session || !data.user || data.user.is_anonymous) throw new Error(invalid)
    verified = true
    const member = await client.from('memberships').select('role')
      .eq('user_id', data.user.id).eq('role', 'teacher').limit(1)
    if (member.error) throw new Error('Could not confirm teacher access. Request a new code and try again.')
    if (!member.data.length) throw new Error(invalid)
    const update = await client.auth.updateUser({ password })
    if (update.error?.code === 'same_password' || update.error?.code === 'weak_password') {
      throw new Error('Choose a different, stronger password and request a new code.')
    }
    if (update.error) throw new Error('The password could not be saved. Request a new code and try again.')
  } finally {
    if (verified) await client.auth.signOut({ scope: 'local' }).catch(() => {})
    await client.auth.dispose()
  }
}
