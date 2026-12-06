import { z } from 'zod'
import {
  displayNameSchema,
  passwordResetSchema,
} from '../accounts/validation.ts'

export const enrollmentDetailsSchema = z.object({
  classId: z.uuid({ error: 'Choose a valid class.' }),
  name: displayNameSchema,
  email: z
    .string({ error: 'Enter a login email.' })
    .trim()
    .toLowerCase()
    .min(1, 'Enter a login email.')
    .max(254, 'Use an email of 254 characters or fewer.')
    .pipe(z.email({ error: 'Enter a valid login email.' })),
})

export const enrollmentSchema = z.intersection(
  enrollmentDetailsSchema,
  passwordResetSchema,
)
export type EnrollmentInput = z.output<typeof enrollmentSchema>
