import type { ComponentProps } from 'react'
import { Input } from '../../components/ui/input'

// Keep invalid text visible for validation. Dropping a separator can turn 1,5 into 15.
export function MarksInput(props: ComponentProps<typeof Input>) {
  return <Input {...props} type="text" inputMode="decimal" />
}
