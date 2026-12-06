// Only an Auth administrator can set app_metadata. Never consult user_metadata for roles.
export function isSuperAdmin(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.chalkpost_role === 'super_admin'
}
