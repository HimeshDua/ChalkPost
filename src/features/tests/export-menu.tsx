import { Menu } from '@base-ui/react/menu'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { FileCsvIcon } from '@phosphor-icons/react/dist/csr/FileCsv'
import { FilePdfIcon } from '@phosphor-icons/react/dist/csr/FilePdf'
import { FileZipIcon } from '@phosphor-icons/react/dist/csr/FileZip'
import { feedbackForAction } from '../../lib/haptics'
import { useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { exportFile, type ExportFormat, type ExportSource } from './export-files'

const formats = [
  { id: 'pdf', label: 'PDF', Icon: FilePdfIcon },
  { id: 'csv', label: 'CSV', Icon: FileCsvIcon },
  { id: 'zip', label: 'PDF and CSV (ZIP)', Icon: FileZipIcon },
] as const

export function ExportMenu({ label, disabled, ...source }: ExportSource & { label: string; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const toast = useWorkspaceToast()
  const name = 'Export ' + label

  async function download(format: ExportFormat) {
    if (busy || disabled) return
    const feedback = feedbackForAction(container.current)
    setBusy(true)
    try {
      const { filename, content } = await exportFile(format, source)
      const link = document.createElement('a')
      const url = URL.createObjectURL(content)
      link.href = url
      link.download = filename
      try {
        link.click()
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      }
    } catch {
      feedback('error')
      toast.error(`Could not export ${label} as ${format.toUpperCase()}. Try again or choose another format.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    // Keep one toolbar item when Base UI inserts focus guards around the open trigger.
    <div ref={container} className="export-menu inline-flex shrink-0">
      <Menu.Root modal={false} open={open} onOpenChange={next => setOpen(next && !busy)}>
        <Menu.Trigger render={<Button type="button" variant="outline" />}
          aria-label={busy ? 'Export in progress' : name} aria-busy={busy} aria-disabled={busy || undefined} disabled={disabled}
          title={disabled ? 'No ' + label + ' to export' : name}>
          Export {busy ? <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" /> : <CaretDownIcon aria-hidden />}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={6} collisionPadding={8} className="z-50">
            <Menu.Popup aria-label={name} className="scroll-m-0! min-w-44 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg">
              {formats.map(({ id, label: text, Icon }) => (
                <Menu.Item key={id} onClick={() => download(id)}
                  className="flex min-h-9 scroll-m-0! cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground [@media(any-pointer:coarse)]:min-h-11">
                  <Icon size={18} aria-hidden />{text}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  )
}
