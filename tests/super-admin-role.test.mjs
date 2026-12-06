import assert from 'node:assert/strict'
import test from 'node:test'
import { isSuperAdmin } from '../supabase/functions/_shared/super-admin.ts'

test('only an explicit server-managed ChalkPost role selects the provisioning workspace', () => {
  assert.equal(isSuperAdmin({ app_metadata: { chalkpost_role: 'super_admin' } }), true)
  for (const user of [null, {}, { user_metadata: { chalkpost_role: 'super_admin' } },
    { role: 'super_admin' }, { app_metadata: { chalkpost_role: 'teacher' } }]) {
    assert.equal(isSuperAdmin(user), false)
  }
})
