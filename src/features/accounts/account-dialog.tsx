import { useRef, type ComponentProps, type ReactNode } from 'react'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog'

type Props = Pick<ComponentProps<'form'>, 'onSubmit' | 'onChange'> & {
  title: string
  description: string
  icon: ReactNode
  submitLabel: string
  busy: boolean
  onClose: () => void
  children: ReactNode
}

export function AccountDialog({
  title, description, icon, submitLabel, busy, onClose, children, onSubmit, onChange,
}: Props) {
  const form = useRef<HTMLFormElement>(null)
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent
        showCloseButton={!busy}
        initialFocus={() => form.current?.querySelector<HTMLInputElement>('input:not([type=hidden])')}
        className="gap-0 rounded-xl bg-muted p-1 sm:max-w-md motion-reduce:animate-none"
      >
        <div className="flex min-w-0 items-center gap-3 px-3 py-3 pr-12">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">{icon}</span>
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold leading-snug">{title}</DialogTitle>
            <DialogDescription className="mt-0.5 text-[0.8125rem] wrap-anywhere">{description}</DialogDescription>
          </div>
        </div>
        <form ref={form} noValidate aria-busy={busy} onSubmit={onSubmit} onChange={onChange}
          className="min-w-0 rounded-[var(--radius)] border bg-background shadow-xs">
          <div className="grid min-w-0 gap-4 p-4 sm:p-5 [&_label]:text-sm [&_label]:font-medium [&_input]:max-sm:min-h-11 [&_input]:max-sm:text-base">
            {children}
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-b-[var(--radius)] border-t bg-muted/20 px-4 py-3 sm:px-5 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal [&_button]:px-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving\u2026' : submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
