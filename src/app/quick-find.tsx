import { Dot } from '../components/dot'
import { Fragment, useEffect, useRef, useState } from 'react'
import { BookOpen, Plus, Search, Settings, TestPaper, Users } from '../components/icons'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { UserCircleIcon } from '@phosphor-icons/react/dist/csr/UserCircle'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { ClassAvatar } from '../components/class-avatar'
import { SubjectIcon } from '../components/subject-icon'
import { Mascot } from '../components/mascots'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { searchDestinations, type Destination } from './destinations'

function DestinationIcon({ page }: { page: Destination }) {
  if (page.classroom) return <ClassAvatar classId={page.classroom.id} avatarKey={page.classroom.avatar_key} />
  if (page.subject) return <SubjectIcon subject={page.subject} size={26} />
  if (page.avatar) return <Mascot variant={page.avatar} size={32} />
  const icons: Record<string, React.ElementType> = {
    '/tests/new': Plus, '/classes': Users, '/library': BookOpen, '/providers': Settings,
    '/profile': UserCircleIcon, '/my-progress': ChartLineUpIcon,
  }
  const Icon = page.section === 'Students' ? UserCircleIcon : icons[page.href] ?? TestPaper
  return <Icon size={20} />
}

export function QuickFind({ pages }: { pages: Destination[] }) {
  const [isOpen, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const results = isOpen ? searchDestinations(pages, query) : []
  const active = Math.min(index, results.length - 1)
  function open() {
    setQuery('')
    setIndex(0)
    setOpen(true)
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('[role=dialog], dialog[open]')
      ) {
        event.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport || !dialog) return
    const resize = () => {
      dialog.style.setProperty('--find-height', viewport.height + 'px')
      dialog.style.setProperty('--find-top', viewport.offsetTop + 'px')
    }
    resize()
    viewport.addEventListener('resize', resize)
    viewport.addEventListener('scroll', resize)
    return () => {
      viewport.removeEventListener('resize', resize)
      viewport.removeEventListener('scroll', resize)
    }
  }, [dialog])
  useEffect(() => {
    if (!isOpen) return
    const list = document.getElementById('destinations')
    if (active === 0 && list) list.scrollTop = 0
    else document.getElementById('destination-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active, query, isOpen])
  function choose(i: number) {
    if (!results[i]) return
    setOpen(false)
    window.location.hash = results[i].href
  }
  const shortcutLabel = navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'
  return (
    <>
      <Button
        variant="outline"
        className="find-trigger"
        onClick={open}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <Search data-icon="inline-start" />
        <span>Search workspace</span> <kbd>{shortcutLabel}</kbd>
      </Button>
      <Dialog open={isOpen} onOpenChange={value => {
        setOpen(value)
        if (!value) { setQuery(''); setIndex(0) }
      }}>
        <DialogContent ref={setDialog} className="find-dialog" showCloseButton={false} initialFocus={input}>
          <DialogHeader className="sr-only">
            <DialogTitle>Search workspace</DialogTitle>
            <DialogDescription>Find a workspace page by name. Use arrow keys to choose a result.</DialogDescription>
          </DialogHeader>
        <div className="find-body">
          <div className="find-field">
            <Search aria-hidden="true" />
            <Input
              ref={input}
              enterKeyHint="go"
              maxLength={120}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-label="Search workspace"
              aria-expanded="true"
              aria-controls="destinations"
              aria-activedescendant={active >= 0 ? 'destination-' + active : undefined}
              placeholder="Search workspace"
              value={query}
              onChange={e => {
                setQuery(e.target.value)
                setIndex(0)
              }}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') choose(active)
                if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  e.preventDefault()
                  setIndex((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
                }
              }}
            />
            {query && <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => {
              setQuery('')
              setIndex(0)
              input.current?.focus()
            }}><XIcon aria-hidden /></Button>}
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
          <div role="listbox" id="destinations" aria-label="Matching pages">
            {results.map((p, i) => {
              const section = p.section ?? 'Workspace'
              const detail = section === 'Students' || section === 'Tests' ? p.context : ''
              return (
                <Fragment key={p.href}>
                  {(!i || section !== (results[i - 1].section ?? 'Workspace')) &&
                    <div className="find-section" aria-hidden="true">{section}</div>}
                  <div role="option" id={'destination-' + i} aria-selected={active === i} onClick={() => choose(i)}>
                    <span className="sr-only">{section}, </span>
                    <span className="find-icon" aria-hidden="true"><DestinationIcon page={p} /></span>
                    <span className="find-label">{p.label}{detail && <small>{detail}</small>}</span>
                  </div>
                </Fragment>
              )
            })}
          </div>
          {!results.length && <p className="flex flex-col items-center gap-2 text-center text-sm" role="status">
            <Dot pose="search" compact />
            No matches found. Try a different name or subject.
          </p>}
          {results.length > 0 && <span className="sr-only" role="status">{results.length} matching {results.length === 1 ? 'page' : 'pages'}</span>}
        </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
