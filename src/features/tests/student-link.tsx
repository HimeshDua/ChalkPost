import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useRef, useState } from 'react'
import { LinkIcon } from '../../components/icons'
import { Button } from '../../components/ui/button'
import { Field, FieldLabel, FieldGroup } from '../../components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { isLocalPreview, studentTestLink } from './test-link'

export function StudentLink({ testId }: { testId: string }) {
  const toast = useWorkspaceToast()
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const url = studentTestLink(window.location.href, testId)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('Link copied.')
      toast.success('Student link copied.', { id: 'student-link-copy' })
    } catch {
      field.current?.focus()
      field.current?.select()
      setMessage('Copy the selected link using your device’s copy command.')
      toast.info('Copy the selected link using your device’s copy command.', { id: 'student-link-copy' })
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <LinkIcon data-icon="inline-start" />
        Student link
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) setMessage('')
        }}
      >
        <DialogContent className="tc-share-dialog">
          <DialogHeader>
            <DialogTitle>Student link</DialogTitle>
            <DialogDescription>
              Only students assigned to this test can open it after signing in.
            </DialogDescription>
          </DialogHeader>
          {isLocalPreview(window.location.hostname) && (
            <p>
              This preview link works only on this computer. Once ChalkPost is
              online, copy the link from the published app.
            </p>
          )}
          <FieldGroup className="tc-share-field">
            <Field>
              <FieldLabel htmlFor="student-test-url">Test URL</FieldLabel>
              <Input
                id="student-test-url"
                ref={field}
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
              />
            </Field>
          </FieldGroup>
          <p className="tc-share-status" role="status">{message}</p>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button type="button" onClick={() => void copy()}>
              Copy link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
