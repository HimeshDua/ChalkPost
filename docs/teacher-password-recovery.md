# Teacher password recovery

On the sign-in screen a teacher can request a single-use code, open the email on any device, then enter the code and a new password in ChalkPost. The teacher signs in again after saving it. No Android deep link is required. Profile password changes still require the current password.

Eligibility comes from a current teacher membership in at least one class. Students keep their classroom password and teacher-managed reset.

## Enable recovery

1. Apply `20261206140700_teacher_recovery_access_token_hook.sql`. Under **Authentication → Hooks**, enable the **Custom Access Token** Postgres hook at `pg-functions://postgres/public/teacher_recovery_access_token`. It checks teacher access before issuing or renewing OTP, magic-link and recovery sessions. If the project already uses a token hook, compose both checks first.
2. Verify the sender domain with Resend. Set `RESEND_API_KEY` and `CHALKPOST_AUTH_EMAIL_FROM` as Supabase Edge Function secrets. Generate a signing secret in the **Send Email** HTTP hook settings. Set its matching value in the Edge Function secret `SEND_EMAIL_HOOK_SECRET`. Never put these values in Vite settings, Git, or the APK.
3. Deploy `supabase functions deploy chalkpost-auth-email --no-verify-jwt`. The endpoint verifies the Supabase webhook signature. Enable the **Send Email** HTTP hook at `https://<project-ref>.supabase.co/functions/v1/chalkpost-auth-email`. This replaces Supabase's default delivery for every Auth email in the project. ChalkPost uses password sign-in, admin-created accounts and fixed login emails. Check any other Auth flows before enabling this hook in a shared project. Dashboard invite recipients need their teacher membership before they redeem the invite. Public signup and email address change emails are unsupported.
4. Keep **Require current password** enabled, public signup disabled, and email rate limits enabled. Configure a short email code expiry and preferably 8 digits (6–10 supported). Use a test project and inboxes you own to confirm a teacher can use a code once and sign in with the new password. Confirm a student receives no recovery email, can still sign in, and can still have their password reset from the roster.
5. Verify both hooks are enabled on the production project and point to these handlers. Do not enable the frontend flag if either check fails. Set `VITE_TEACHER_EMAIL_RECOVERY=true` before building the PWA or packaging Android. This shows the recovery entry point. The two server hooks enforce the permission. Existing APK installations require an updated build.

Keep codes, passwords and email payloads out of logs. If delivery stops, keep the access checks enabled while restoring the sender. Disabling the Auth hooks removes their protection for direct API requests as well.
