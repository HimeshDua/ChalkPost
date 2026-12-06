import { collectFieldErrors } from '../src/lib/field-errors.ts'
import { deepEqual, equal } from 'node:assert/strict'
import { test } from 'node:test'
import {
  displayNameSchema,
  passwordResetSchema,
  profileUpdateSchema,
  signInSchema,
} from '../src/features/accounts/validation.ts'

test('sign-in trims the email and preserves the password exactly', () => {
  const input = { email: '  teacher@example.com  ', password: '  coral river moon  ' }
  deepEqual(signInSchema.parse(input), { email: 'teacher@example.com', password: '  coral river moon  ' })
  equal(signInSchema.safeParse({ email: 'teacher', password: '' }).success, false)
  equal(signInSchema.safeParse({ email: null, password: null }).success, false)
  equal(signInSchema.safeParse({ email: 'student@example.com', password: 'short' }).success, true)
})

test('display names reject whitespace and enforce the existing 80-character form limit', () => {
  equal(displayNameSchema.parse('  Aisha Khan  '), 'Aisha Khan')
  equal(displayNameSchema.safeParse('\t  \n').success, false)
  equal(displayNameSchema.safeParse('a'.repeat(80)).success, true)
  equal(displayNameSchema.safeParse('a'.repeat(81)).success, false)
})

test('profile updates accept a single changed field without replacing the other', () => {
  deepEqual(profileUpdateSchema.parse({ displayName: null, avatarKey: 'frog' }), {
    displayName: null,
    avatarKey: 'frog',
  })
  deepEqual(profileUpdateSchema.parse({ displayName: '  Himesh  ', avatarKey: null }), {
    displayName: 'Himesh',
    avatarKey: null,
  })
  equal(profileUpdateSchema.safeParse({ displayName: null, avatarKey: null }).success, false)
  equal(profileUpdateSchema.safeParse({ displayName: '', avatarKey: 'owl' }).success, false)
  equal(profileUpdateSchema.safeParse({ displayName: null, avatarKey: 'uploaded-photo' }).success, false)
})

test('password reset checks both characters and UTF-8 bytes against the function limits', () => {
  const parse = password => passwordResetSchema.safeParse({ password, confirmPassword: password })
  equal(parse('a'.repeat(7)).success, false)
  equal(parse('a'.repeat(8)).success, false)
  equal(parse('orchid river'+ 'a'.repeat(60)).success, true)
  equal(parse('a'.repeat(73)).success, false)
  equal(parse('orchid river' + 'é'.repeat(30)).success, true)
  equal(parse('é'.repeat(37)).success, false)
  equal(parse('orchid river' + '😀'.repeat(15)).success, true)
  equal(parse('😀'.repeat(19)).success, false)
  equal(parse('a'.repeat(129)).success, false)
  equal(parse('  coral river moon  ').data.password, '  coral river moon  ')
})

test('confirmation mismatch belongs to the confirmation field and errors contain no input value', () => {
  const result = passwordResetSchema.safeParse({
    password: 'example password',
    confirmPassword: 'different',
  })
  equal(result.success, false)
  deepEqual(collectFieldErrors(result.error), { confirmPassword: 'The passwords do not match.' })
  equal(JSON.stringify(collectFieldErrors(result.error)).includes('example password'), false)
})

test('each invalid field keeps its first validation message', () => {
  const result = signInSchema.safeParse({ email: '', password: '' })
  equal(result.success, false)
  deepEqual(collectFieldErrors(result.error), {
    email: 'Enter your email address.',
    password: 'Enter your password.',
  })
})

test('rejects predictable passwords and invisible names while supporting multilingual names', () => {
  for (const password of ['Password123456!', 'abcabcabcabc', '123456789012', '            ']) {
    equal(passwordResetSchema.safeParse({ password, confirmPassword: password }).success, false)
  }
  for (const name of ['1234', '\u200b', 'A\u202eB', '<script>']) equal(displayNameSchema.safeParse(name).success, false)
  equal(displayNameSchema.safeParse('محمد علی').success, true)
})

test('strength feedback respects policy and Unicode byte boundaries', async () => {
  const { passwordStrength, passwordProblem } = await import('../supabase/functions/_shared/password.ts')
  equal(passwordStrength(''), 0)
  equal(passwordStrength('password123456'), 1)
  equal(passwordStrength('orchid river'), 2)
  equal(passwordStrength('orchid river copper sunrise'), 3)
  equal(passwordProblem('orchid river' + '😀'.repeat(15)), '')
  equal(Boolean(passwordProblem('orchid river!' + '😀'.repeat(15))), true)
})
