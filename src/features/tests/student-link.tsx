import type { Test } from '../../domain/classroom'
import { SubjectIcon } from '../../components/subject-icon'
import { useRef, useState } from 'react'
import { Check, LinkIcon } from '../../components/icons'
import { Button } from '../../components/ui/button'
import { Field, FieldLabel } from '../../components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { isLocalPreview, studentTestLink } from './test-link'

export function StudentLink({ test }: { test: Pick<Test, 'id' | 'title' | 'subject'> }) {
  const copyButton = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const url = studentTestLink(window.location.href, test.id)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('Link copied.')
    } catch {
      field.current?.focus()
      field.current?.select()
      setMessage('Copy the selected link using your device’s copy command.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={value => {
      setOpen(value)
      if (!value) setMessage('')
    }}>
      <DialogTrigger render={<Button type="button" variant="outline" title="Student link" />}>
        <LinkIcon data-icon="inline-start" />
        <span className="tc-action-caption">Student link</span>
      </DialogTrigger>
      <DialogContent className="tc-share-dialog" initialFocus={copyButton}>
        <DialogHeader className="px-3 py-3 pe-10">
          <DialogTitle className="flex min-w-0 items-center gap-2.5">
            <SubjectIcon subject={test.subject} size={28} />
            <span className="min-w-0 text-base font-semibold leading-snug wrap-anywhere">
              <span className="sr-only">Student link for </span>{test.title}
            </span>
          </DialogTitle>
          <DialogDescription>Only assigned students can open this test after signing in.</DialogDescription>
        </DialogHeader>
        <div className="tc-share-field">
          <Field>
            <FieldLabel htmlFor="student-test-url">Test link</FieldLabel>
            <div className="tc-share-controls">
              <Input id="student-test-url" ref={field} readOnly value={url}
                onFocus={event => event.currentTarget.select()} />
              <Button type="button" ref={copyButton} onClick={() => void copy()}>
                {message === 'Link copied.' && <Check aria-hidden />}
                {message === 'Link copied.' ? 'Copied' : 'Copy link'}
              </Button>
            </div>
          </Field>
          {isLocalPreview(window.location.hostname) && (
            <p className="tc-share-note"><strong>Local preview.</strong> This link only works on this device. Share the link from the published app.</p>
          )}
          <p className={message === 'Link copied.' ? 'sr-only' : 'tc-share-status'} role="status">{message}</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
