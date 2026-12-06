import { useId } from 'react'
import { ClassAvatar } from '../../components/class-avatar'
import { Button } from '../../components/ui/button'
import { Checkbox } from '../../components/ui/checkbox'
import { FieldLegend, FieldSet } from '../../components/ui/field'
import type { Class } from '../../domain/classroom'

export function BatchPicker({ classes, value, onChange, disabled = false }: {
  classes: Class[]
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}) {
  const id = useId()
  const selected = new Set(value)
  const count = classes.filter(item => selected.has(item.id)).length

  return (
    <FieldSet disabled={disabled} className="min-w-0 gap-2">
      <FieldLegend variant="label">Batches</FieldLegend>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={`${id}-summary`} className="text-sm text-muted-foreground">
          {count} of {classes.length} selected
        </p>
        {classes.length > 1 && !disabled && <Button type="button" variant="ghost" size="sm" className="min-h-11"
          onClick={() => onChange(count === classes.length ? [] : classes.map(item => item.id))}>
          {count === classes.length ? 'Clear all' : 'Select all'}
        </Button>}
      </div>
      {classes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No batches available.</p>
      ) : (
        <div aria-describedby={`${id}-summary`} className="flex max-h-64 min-w-0 flex-col gap-1 overflow-y-auto p-1">
          {classes.map(item => (
            <label key={item.id} htmlFor={`${id}-${item.id}`}
              className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted has-disabled:cursor-not-allowed has-disabled:opacity-50">
              <Checkbox id={`${id}-${item.id}`} checked={selected.has(item.id)} disabled={disabled}
                onCheckedChange={checked => onChange(checked
                  ? [...new Set([...classes.filter(group => selected.has(group.id)).map(group => group.id), item.id])]
                  : classes.filter(group => selected.has(group.id) && group.id !== item.id).map(group => group.id))} />
              <ClassAvatar classId={item.id} avatarKey={item.avatar_key} />
              <span className="min-w-0 wrap-anywhere text-sm">{item.name}</span>
            </label>
          ))}
        </div>
      )}
    </FieldSet>
  )
}
