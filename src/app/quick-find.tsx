import { Dot } from '../components/dot'
import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronRight, ClipboardList, Plus, Search, Users } from '../components/icons'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import type { Destination } from './destinations'

export function QuickFind({ pages }: { pages: Destination[] }) {
  const [isOpen, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const results = pages.filter(p =>
    (p.label + ' ' + p.context).toLowerCase().includes(query.trim().toLowerCase()),
  )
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
    if (isOpen)
      document.getElementById('destination-' + active)?.scrollIntoView({ block: 'nearest' })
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
        <DialogContent className="find-dialog" showCloseButton={false}>
          <DialogHeader className="sr-only">
            <DialogTitle>Search workspace</DialogTitle>
            <DialogDescription>Find a workspace page by name. Use arrow keys to choose a result.</DialogDescription>
          </DialogHeader>
        <div className="find-body">
          <div className="find-field">
            <Search aria-hidden="true" />
            <Input
              ref={input}
              autoFocus
              maxLength={120}
              autoComplete="off"
              role="combobox"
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
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
          </div>
          <div role="listbox" id="destinations" aria-label="Matching pages">
            {results.map((p, i) => {
              const Icon = p.href === '/tests/new' ? Plus
                : p.href.startsWith('/classes') || p.href.startsWith('/students/') ? Users
                : p.href === '/profile' ? BookOpen : ClipboardList
              return (
              <div
                key={p.href}
                role="option"
                id={'destination-' + i}
                aria-selected={active === i}
                onClick={() => choose(i)}
              >
                <span className="find-icon"><Icon size={17} /></span>
                <span className="find-label">{p.label}<small>{p.context}</small></span>
                <ChevronRight size={16} />
              </div>
              )
            })}
          </div>
          {!results.length && <p className="flex flex-col items-center gap-2 text-center text-sm" role="status">
            <Dot pose="search" compact />
            No matches found
          </p>}
          <span className="sr-only" role="status">{results.length} matching {results.length === 1 ? 'page' : 'pages'}</span>
        </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
