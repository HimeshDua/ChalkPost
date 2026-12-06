import { SubjectLabel } from '../../components/subject-icon'
import { DisclosureCaret } from '../../components/disclosure-caret'
import { useState } from 'react'
import { BellIcon } from '@phosphor-icons/react/dist/csr/Bell'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Chip } from '../../components/ui/chip'
import { dateLabel, gradeResult } from '../../domain/classroom'
import { StudentCharts } from '../classes/student-charts'
import { studentTestPath } from './test-link'
import type { studentDashboard } from './student-dashboard'

type Dashboard = ReturnType<typeof studentDashboard>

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
  const [readIds, setReadIds] = useState(() => readNotificationIds(key))
  const [expanded, setExpanded] = useState(false)
  const read = new Set(readIds)
  const unread = notifications.filter(item => !read.has(item.id)).length
  const rows = expanded ? notifications : notifications.slice(0, 5)
  function markRead(ids: string[]) {
    const next = notifications.filter(item => read.has(item.id) || ids.includes(item.id)).map(item => item.id)
    setReadIds(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Read state still works for this visit. */ }
  }
  return (
    <Card className="people-panel student-notifications" role="region" aria-labelledby="student-notifications-heading">
      <header className="student-section-heading">
        <h2 id="student-notifications-heading"><BellIcon aria-hidden />Notifications <Chip label={String(unread)} /></h2>
        {unread > 0 && <Button variant="ghost" onClick={() => markRead(notifications.map(item => item.id))}>Mark all read</Button>}
      </header>
      {notifications.length ? <ul className="student-notification-list">
        {rows.map(item => <li key={item.id} data-unread={!read.has(item.id)}>
          <a href={'#' + studentTestPath(item.testId)} onClick={() => markRead([item.id])}>
            <span><strong>{item.title}</strong>{!read.has(item.id) && <span className="sr-only">, unread</span>}<span>{item.detail}</span></span>
            <time dateTime={item.date}>{dateLabel(item.date)}</time>
          </a>
          {!read.has(item.id) && <Button variant="ghost" size="icon" aria-label={'Mark read: ' + item.title + ', ' + item.detail} onClick={() => markRead([item.id])}><CheckIcon aria-hidden /></Button>}
        </li>)}
      </ul> : <p className="student-section-empty">Assignments and approved marks will appear here.</p>}
      {notifications.length > 5 && (
        <div className="student-section-footer">
          <Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show fewer notifications' : `Show all ${notifications.length} notifications`}
            <DisclosureCaret />
          </Button>
        </div>
      )}
      <p className="student-notification-note">Read status is saved on this device.</p>
    </Card>
  )
}

export function StudentOverview({ dashboard, studentId }: { dashboard: Dashboard; studentId: string }) {
  const scores = dashboard.record?.scores ?? []
  const recent = [...scores].sort((a, b) => Date.parse(b.assignment.approved_at ?? b.date) - Date.parse(a.assignment.approved_at ?? a.date)).slice(0, 3)
  return (
    <>
      <div className="student-overview-grid">
        <Card className="people-panel" role="region" aria-labelledby="recent-results-heading">
          <header className="student-section-heading"><h2 id="recent-results-heading">Recent results</h2><a href="#/my-progress">My progress</a></header>
          {recent.length ? <ul className="student-recent-results">
            {recent.map(row => {
              const result = gradeResult(row.marks, row.maximum)
              return <li key={row.id}><a href={row.href}>
                <span><strong>{row.title}</strong><small><SubjectLabel subject={row.subject} /> · {row.marks} / {row.maximum} marks</small></span>
                <span><strong>{result.percentage}%</strong><small>Grade {result.grade}</small></span>
              </a></li>
            })}
          </ul> : <p className="student-section-empty">Your results will appear after your teacher approves your marks.</p>}
        </Card>
        <StudentNotifications key={studentId} notifications={dashboard.notifications} studentId={studentId} />
      </div>
      {scores.length > 0 ? <section className="student-record student-dashboard-chart" aria-label="Subject averages and progress"><StudentCharts scores={scores} /></section> : <p className="student-progress-empty">Subject averages and progress charts will appear after your first approved result.</p>}
    </>
  )
}
