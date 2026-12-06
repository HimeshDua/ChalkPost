import { Dot, type DotPose } from './dot'
import { Alert, AlertDescription } from './ui/alert'
import { Chip } from './ui/chip'
import { Empty as EmptyState, EmptyHeader, EmptyTitle, EmptyDescription, EmptyContent } from './ui/empty'
import { Field, FieldLabel, FieldError } from './ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Checkbox } from './ui/checkbox'
import { cn } from 'cn'
import { useId, type ReactNode } from 'react'
import { buttonVariants } from './ui/button'

export function Brand() {
  return (
    <div className="brand">
      <img className="brand-icon" src="/dot/icon-96.png" alt="" />
      ChalkPost
    </div>
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode
  description?: string
  action?: ReactNode
}) {
  return (
    <header className="page-heading">
      <div className="heading-row">
        <div>
          <h1 className="min-w-0 [overflow-wrap:anywhere]">{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
    </header>
  )
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <Alert className="cp-notice" variant={error ? 'destructive' : 'default'} role={error ? 'alert' : 'status'}>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

export function Empty({
  pose = 'peek',
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
  pose?: DotPose
}) {
  return (
    <EmptyState className="border">
      <EmptyHeader>
        <Dot pose={pose} />
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </EmptyState>
  )
}

export function Status({ label }: { label: string }) {
  const tone = label === 'Approved' || label === 'Assigned' ? 'success' : label === 'Pending review' ? 'attention' : 'neutral'
  return <Chip label={label} tone={tone} />
}

export function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className={buttonVariants({ size: 'lg' })} href={href}>
      {children}
    </a>
  )
}

export function SelectField({
  label,
  options,
  value,
  onChange,
  isDisabled,
  error,
  className,
}: {
  label: string
  options: { id: string; name: string }[]
  value: string
  onChange: (value: string) => void
  isDisabled?: boolean
  className?: string
  error?: string
}) {
  const errorId = useId()
  const selectedValue = options.some(item => item.id === value) ? value : null
  return (
    <Field className={cn('min-w-0', className)} data-invalid={Boolean(error)} data-disabled={isDisabled}>
      <FieldLabel htmlFor={errorId + '-select'}>{label}</FieldLabel>
      <Select
        items={options.map(item => ({ value: item.id, label: item.name }))}
        value={selectedValue}
        disabled={isDisabled}
        onValueChange={nextValue => {
          if (nextValue !== null) onChange(nextValue)
        }}
      >
        <SelectTrigger
          className="w-full py-1"
          id={errorId + '-select'}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        >
          <SelectValue placeholder={'Select ' + label.toLowerCase()} />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
            {options.length === 0 && <SelectItem value="" disabled>No options available</SelectItem>}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error && <FieldError id={errorId} role="alert">{error}</FieldError>}
    </Field>
  )
}

export function CheckOption({
  children,
  checked,
  onChange,
  isDisabled,
}: {
  children: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  isDisabled?: boolean
}) {
  const id = useId()
  return (
    <Field orientation="horizontal" data-disabled={isDisabled}>
      <Checkbox id={id} checked={checked} disabled={isDisabled} onCheckedChange={onChange} />
      <FieldLabel htmlFor={id}>{children}</FieldLabel>
    </Field>
  )
}
