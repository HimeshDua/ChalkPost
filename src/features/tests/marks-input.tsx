import type { ComponentProps } from 'react'
import { Input } from '../../components/ui/input'
import { normalizeMarksEdit, marksEntryHint } from './marks-entry'

type Props = ComponentProps<typeof Input> & {
  onRejectedValue?: (message: string) => void
}

// Callers opting into filtering keep a rejection error until the next accepted edit.
export function MarksInput({ onChange, onPaste, onRejectedValue, ...props }: Props) {
  return <Input {...props} type="text" inputMode="decimal"
    onPaste={event => {
      onPaste?.(event)
      if (event.defaultPrevented || !onRejectedValue) return
      const input = event.currentTarget
      const pasted = event.clipboardData.getData('text')
      const next = input.value.slice(0, input.selectionStart ?? 0) + pasted + input.value.slice(input.selectionEnd ?? input.value.length)
      if (props.maxLength && next.length > props.maxLength) {
        event.preventDefault()
        onRejectedValue('Use a shorter number.')
        return
      }
      if (normalizeMarksEdit(next) === null) {
        event.preventDefault()
        onRejectedValue(marksEntryHint)
      }
    }}
    onChange={event => {
      if (!onRejectedValue) {
        onChange?.(event)
        return
      }
      const normalized = normalizeMarksEdit(event.target.value)
      if (normalized === null) {
        event.target.value = String(props.value ?? '')
        onRejectedValue(marksEntryHint)
        return
      }
      event.target.value = normalized
      onChange?.(event)
    }}
  />
}
