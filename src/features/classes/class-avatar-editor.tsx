import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Backend } from '../../data/backend'
import { errorMessage } from '../../data/backend'
import type { Class } from '../../domain/classroom'
import { classEmblems, classEmblemFor } from '../../domain/class-avatar'
import { AvatarPicker } from '../../components/avatar-picker'
import { ClassAvatar } from '../../components/class-avatar'
import { Notice } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from '../../components/ui/dialog'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { feedbackForAction } from '../../lib/haptics'

export function ClassAvatarEditor({ group, client, refresh }: {
  group: Class
  client: Backend
  refresh: () => Promise<boolean>
}) {
  const toast = useWorkspaceToast()
  const [open, setOpen] = useState(false)
  const [edited, setEdited] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const current = saved ?? classEmblemFor(group.id, group.avatar_key)
  const selected = edited ?? current
  const dirty = selected !== current

  useEffect(() => {
    setSaved(null)
    setEdited(null)
    setMessage(null)
  }, [group.id, group.avatar_key])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !dirty) return
    const feedback = feedbackForAction(event.currentTarget)
    setBusy(true)
    setMessage(null)
    try {
      const { error } = await client.rpc('set_class_avatar', {
        p_class_id: group.id,
        p_avatar_key: selected,
      })
      if (error) throw error
      setSaved(selected)
      setEdited(null)
      const refreshed = await refresh()
      if (refreshed) {
        setSaved(null)
        toast.success('Class emblem saved.')
        feedback('success')
        setOpen(false)
      } else {
        setMessage({ text: 'Class emblem saved. Refresh the page to update all class views.', error: false })
        feedback('success')
      }
    } catch (cause) {
      setMessage({ text: errorMessage(cause), error: true })
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setOpen(next)
      setEdited(null)
      setMessage(null)
    }}>
      <DialogTrigger render={<Button type="button" variant="outline" className="gap-2 [@media(pointer:coarse)]:min-h-11" />}>
        <ClassAvatar classId={group.id} avatarKey={current} className="size-5" />
        Change class avatar
      </DialogTrigger>
      <DialogContent
        showCloseButton={!busy}
        className="gap-0 rounded-xl bg-muted p-1 sm:max-w-[25rem]"
      >
        <div className="flex min-w-0 items-center gap-3 px-3 py-3 pr-12">
          <ClassAvatar classId={group.id} avatarKey={selected} className="size-10" />
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold leading-snug">Class emblem</DialogTitle>
            <DialogDescription className="mt-0.5 text-[0.8125rem] wrap-anywhere">
              {group.name}
            </DialogDescription>
          </div>
        </div>
        <form onSubmit={save} aria-busy={busy}
          className="min-w-0 rounded-[var(--radius)] border bg-background shadow-xs">
          <div className="grid min-w-0 gap-3 p-3 sm:p-4 [&_legend]:sr-only
            [&_.people-mascot-options]:grid-cols-3
            [&_.people-mascot-choice]:rounded-[var(--radius)]
            [&_.people-mascot-choice]:pt-4 [&_.people-mascot-choice]:pb-2.5
            [&_.people-mascot-choice]:gap-2 [&_.people-mascot-choice]:text-center
            [&_.people-mascot-check]:right-1 [&_.people-mascot-check]:top-1
            motion-safe:[&_.people-mascot-choice]:transition-colors">
            <AvatarPicker
              label="Class emblem"
              options={classEmblems}
              value={selected}
              disabled={busy}
              onChange={key => { setEdited(key); setMessage(null) }}
              renderAvatar={key => (
                <ClassAvatar classId={group.id} avatarKey={key} className="size-10 sm:size-12" />
              )}
            />
            {message && <Notice error={message.error}>{message.text}</Notice>}
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-b-[var(--radius)] border-t bg-muted/20 px-3 py-3 sm:px-4 [&_button]:min-h-11">
            <DialogClose render={<Button type="button" variant="outline" disabled={busy} />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={busy || !dirty}>
              {busy ? 'Saving\u2026' : 'Save emblem'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
