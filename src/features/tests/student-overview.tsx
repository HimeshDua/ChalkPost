import { Popover } from '@base-ui/react/popover'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { useEffect, useRef, useState } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { ChecksIcon } from '@phosphor-icons/react/dist/csr/Checks'
import { BellIcon } from '@phosphor-icons/react/dist/csr/Bell'
import { EnvelopeOpenIcon } from '@phosphor-icons/react/dist/csr/EnvelopeOpen'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { SubjectIcon } from '../../components/subject-icon'
import { Close } from '../../components/icons'
import { Button } from '../../components/ui/button'
import { Chip } from '../../components/ui/chip'
import { useIsMobile } from '../../hooks/use-mobile'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '../../components/ui/sheet'
import { notificationDays, type studentDashboard } from './student-dashboard'
import { studentTestPath } from './test-link'

type Dashboard = ReturnType<typeof studentDashboard>

const notificationTime = new Intl.DateTimeFormat('en-PK', { hour: 'numeric', minute: '2-digit' })

function readNotificationIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function StudentNotifications({ notifications, studentId }: {
  notifications: Dashboard['notifications']
  studentId: string
}) {
  const key = 'chalkpost-notifications:' + studentId
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [open])
  const [readIds, setReadIds] = useState(() => readNotificationIds(key))
  const read = new Set(readIds)
  const unread = notifications.filter(item => !read.has(item.id)).length
  const unreadLabel = `${unread} unread`
  const countLabel = unread > 99 ? '99+' : String(unread)

  function markRead(ids: string[]) {
    const next = [...new Set([...readIds, ...ids])]
    setReadIds(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Read state still works for this visit. */ }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="student-notification-trigger" />}
        aria-label={`Notifications, ${unreadLabel}`}
        title={`Notifications, ${unreadLabel}`}
      >
        <BellIcon aria-hidden="true" />
        {unread > 0 && (
          <span className="student-notification-count" aria-hidden="true">
            {countLabel}
          </span>
        )}
      </SheetTrigger>
      <SheetContent side={isMobile ? 'bottom' : 'right'} className="student-notification-sheet motion-reduce:transition-none" showCloseButton={false}>
        <header className="student-notification-header">
          <div className="student-notification-heading">
            <SheetTitle>Notifications</SheetTitle>
            <Popover.Root>
              <Popover.Trigger render={<Button variant="ghost" size="icon" />} aria-label="About test notifications">
                <InfoIcon size={16} aria-hidden="true" />
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner sideOffset={4} collisionPadding={12} className="z-50">
                  <Popover.Popup className="student-notification-help">
                    <Popover.Title className="font-semibold">About notifications</Popover.Title>
                    <Popover.Description>Opening a test from this list marks its notification as read. Read status is saved on this device.</Popover.Description>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </div>
          <SheetClose render={<Button variant="ghost" size="icon" />} aria-label="Close notifications">
            <Close size={16} aria-hidden="true" />
          </SheetClose>
        </header>
        <NotificationInbox notifications={notifications} read={read} unread={unread} markRead={markRead}
          onOpenTest={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}

function NotificationInbox({ notifications, read, unread, markRead, onOpenTest }: {
  notifications: Dashboard['notifications']
  read: ReadonlySet<string>
  unread: number
  markRead: (ids: string[]) => void
  onOpenTest: () => void
}) {
  const [view, setView] = useState<'all' | 'unread'>('all')
  const allTab = useRef<HTMLButtonElement>(null)
  const unreadTab = useRef<HTMLButtonElement>(null)
  const days = notificationDays(notifications, view === 'unread' ? read : undefined)

  if (!notifications.length) return (
    <div className="student-notification-empty">
      <BellIcon size={28} aria-hidden="true" />
      <strong>No notifications yet</strong>
      <p>New tests and approved marks will appear here.</p>
    </div>
  )

  return (
    <Tabs.Root className="student-inbox" value={view} onValueChange={next => {
      if (next === 'all' || next === 'unread') setView(next)
    }}>
      <div className="student-notification-toolbar">
        <Tabs.List className="class-record-tabs" aria-label="Filter notifications">
          <Tabs.Tab value="all" ref={allTab}>All</Tabs.Tab>
          <Tabs.Tab value="unread" ref={unreadTab}>
            Unread <Chip label={String(unread)} />
          </Tabs.Tab>
        </Tabs.List>
        {unread > 0 && (
          <Button variant="ghost" size="sm" onClick={() => {
            (view === 'all' ? allTab : unreadTab).current?.focus()
            markRead(notifications.map(item => item.id))
          }}>
            <ChecksIcon aria-hidden="true" /> Mark all read
          </Button>
        )}
      </div>
      <span role="status" className="sr-only">{unread} unread notifications</span>
      <Tabs.Panel key={view} value={view} className="student-notification-scroll">
        {days.length === 0 && (
          <div className="student-notification-empty">
            <CheckCircleIcon size={28} aria-hidden="true" />
            <strong>You're all caught up</strong>
            <Button variant="outline" size="sm" onClick={() => { setView('all'); allTab.current?.focus() }}>View all notifications</Button>
          </div>
        )}
        {days.map(([day, items]) => (
          <section key={day} className="student-notification-day">
            <h3>{day}</h3>
            <ul className="student-notification-list">
              {items.map(item => {
                const isUnread = !read.has(item.id)
                return (
                  <li key={item.id} data-unread={isUnread}>
                    <a href={'#' + studentTestPath(item.testId)}
                      onClick={event => {
                        if (isUnread) markRead([item.id])
                        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) onOpenTest()
                      }}>
                      <SubjectIcon subject={item.subject} size={28} className="student-notification-subject-icon shrink-0" />
                      <span className="student-notification-copy">
                        {isUnread && <span className="sr-only">Unread</span>}
                        <strong>{item.testTitle}</strong>
                        <span className="student-notification-subject sr-only">{item.subject}<span className="sr-only">. </span></span>
                        <span className="student-notification-meta">
                          {item.kind === 'approved'
                            ? <Chip tone="success" label={`Approved · ${item.marks} / ${item.maximum}`} />
                            : <Chip tone="info" label="Assigned" />}
                          <time dateTime={item.date}>{notificationTime.format(new Date(item.date))}</time>
                        </span>
                      </span>
                    </a>
                    {isUnread && (
                      <Button variant="ghost" size="icon"
                        aria-label={`Mark ${item.testTitle} as read (${item.title})`}
                        title="Mark as read"
                        onClick={event => {
                          const row = event.currentTarget.closest('li')
                          const target = view === 'all' ? row?.querySelector('a')
                            : row?.nextElementSibling?.querySelector('a')
                              ?? row?.closest('section')?.nextElementSibling?.querySelector('a')
                              ?? unreadTab.current
                          target?.focus()
                          markRead([item.id])
                        }}>
                        <EnvelopeOpenIcon aria-hidden="true" />
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </Tabs.Panel>
    </Tabs.Root>
  )
}
