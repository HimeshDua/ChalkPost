import type { ReactNode } from 'react'
import { Radio } from '@base-ui/react/radio'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { RadioGroup } from './ui/radio-group'
import { FieldLegend, FieldSet } from './ui/field'
import '../styles/people.css'

export function AvatarPicker<Key extends string>({
  label,
  options,
  value,
  onChange,
  renderAvatar,
  disabled = false,
}: {
  label: string
  options: readonly { key: Key; label: string }[]
  value: Key
  onChange: (key: Key) => void
  renderAvatar: (key: Key) => ReactNode
  disabled?: boolean
}) {
  return (
    <FieldSet disabled={disabled}>
      <FieldLegend variant="label">{label}</FieldLegend>
      <RadioGroup
        className="people-mascot-options"
        aria-label={label}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const option = options.find((item) => item.key === next)
          if (option) onChange(option.key)
        }}
      >
        {options.map((option) => (
          <Radio.Root
            className="people-mascot-choice"
            key={option.key}
            value={option.key}
            disabled={disabled}
            aria-label={option.label}
          >
            <span aria-hidden="true">{renderAvatar(option.key)}</span>
            <span>{option.label}</span>
            <Radio.Indicator className="people-mascot-check">
              <CheckIcon weight="bold" aria-hidden />
            </Radio.Indicator>
          </Radio.Root>
        ))}
      </RadioGroup>
    </FieldSet>
  )
}
