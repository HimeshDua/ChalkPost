import { passwordMin, passwordBytes, passwordProblem } from '../../../supabase/functions/_shared/password.ts'
import { avatarKeys } from '../../domain/avatar.ts'
import { z } from 'zod'

export const accountLimits = { name: 80, passwordMin, passwordMax: 128, passwordBytes } as const

export const displayNameSchema = z
  .string({ error: 'Enter a display name.' })
  .trim()
  .min(1, 'Enter a display name.')
  .regex(/\p{L}/u, 'Include at least one letter in your name.')
  .regex(/^[^\p{Cc}\u202A-\u202E\u2066-\u2069<>]*$/u, 'Remove control characters or angle brackets.')
  .max(accountLimits.name, `Use ${accountLimits.name} characters or fewer for the display name.`)

export const studentNameSchema = z.object({ name: displayNameSchema })

export const avatarKeySchema = z.enum(avatarKeys, {
  error: 'Choose one of the available profile pictures.',
})

export const signInSchema = z.object({
  email: z
    .string({ error: 'Enter your email address.' })
    .trim()
    .min(1, 'Enter your email address.')
    .pipe(z.email({ error: 'Enter a valid email address.' })),
  password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.'),
})

export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema.nullable(),
    avatarKey: avatarKeySchema.nullable(),
  })
  .refine(value => value.displayName !== null || value.avatarKey !== null, {
    message: 'Change your name or profile picture before saving.',
    path: ['displayName'],
  })

export const passwordResetSchema = z
  .object({
    password: z
      .string({ error: 'Enter a new password.' })
      .min(1, 'Enter a new password.')
      .superRefine((value, context) => {
        const message = passwordProblem(value)
        if (message) context.addIssue({ code: 'custom', message })
      }),
    confirmPassword: z
      .string({ error: 'Confirm the new password.' })
      .min(1, 'Confirm the new password.'),
  })
  .refine(value => value.password === value.confirmPassword, {
    message: 'The passwords do not match.',
    path: ['confirmPassword'],
  })

export const changePasswordSchema = passwordResetSchema
  .safeExtend({ current: z.string().min(1, 'Enter your current password.') })
  .refine(value => value.current !== value.password, {
    message: 'Choose a different password.',
    path: ['password'],
  })
