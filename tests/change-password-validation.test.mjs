import { test } from 'node:test'
import { equal, deepEqual } from 'node:assert/strict'
import { changePasswordSchema } from '../src/features/accounts/validation.ts'
import { collectFieldErrors } from '../src/lib/field-errors.ts'

test('password changes validate current password and new password independently', () => {
  const value = { current: '', password: 'orchid river copper sunrise', confirmPassword: 'orchid river copper sunrise' }
  const invalid = changePasswordSchema.safeParse(value)
  equal(invalid.success, false)
  deepEqual(collectFieldErrors(invalid.error), { current: 'Enter your current password.' })
  equal(changePasswordSchema.safeParse({ ...value, current: 'old password' }).success, true)
})

test('password changes reject reuse and keep confirmation errors when current password changes', () => {
  const value = { current: 'orchid river copper sunrise', password: 'orchid river copper sunrise', confirmPassword: 'different' }
  const invalid = changePasswordSchema.safeParse(value)
  equal(invalid.success, false)
  deepEqual(collectFieldErrors(invalid.error), {
    confirmPassword: 'The passwords do not match.',
    password: 'Choose a different password.',
  })
  const corrected = changePasswordSchema.safeParse({ ...value, current: 'another current password' })
  equal(corrected.success, false)
  deepEqual(collectFieldErrors(corrected.error), { confirmPassword: 'The passwords do not match.' })
})
