# Add a teacher

Sign in to ChalkPost with a dedicated super admin account to open **Add teacher**. Enter the teacher’s name, verified email and a unique temporary password. You can choose a profile avatar or keep the default. Select the existing classes they should manage. Each class shows the same avatar used in the classroom workspace. One account works across all selected classes.

Share the temporary password privately. The teacher can sign in immediately and choose their own password under **Profile → Change password**. This flow does not send an invitation or require an email provider. It does not change existing accounts or create new classes.

## Owner setup

Apply the teacher provisioning and teacher avatar migrations, deploy the `create-teacher` Edge Function, then release the updated frontend. The form keeps the default teacher picture until both the function and the avatar migration are ready. Classes without saved emblems use their usual ID-based emblems. The function authenticates callers itself using Supabase Auth. Use the same gateway configuration as the existing `create-student` function. Keep server keys out of frontend build variables.

Create a separate confirmed password account in Supabase Authentication. Use a strong unique password and do not add this account to any class. Use a trusted server-side Supabase admin client to grant the role to its verified Auth user ID:

```ts
const { error } = await admin.auth.admin.updateUserById(verifiedUserId, {
  app_metadata: { chalkpost_role: 'super_admin' },
})
if (error) throw error
```

The owner grants this role manually. No ChalkPost form can grant it. Use Auth app metadata, which users cannot edit themselves. Sign out and sign in again to refresh the workspace. To revoke provisioning, set the same metadata field to `null`. The function verifies current permissions on every request.

Super admin is a provisioning permission. It does not grant classroom membership or access to marks. Keep teacher and super admin accounts separate so independently granted classroom permissions do not overlap.
