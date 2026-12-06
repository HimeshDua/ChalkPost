import { useState } from 'react'
import { Button } from '../../components/ui/button'
import type { Backend } from '../../data/backend'
import { StudentEditor, type EditorMode } from './student-editor'
import { useStudentContact } from './student-contact'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { PageHeader } from '../../components/classroom'
import { Mascot } from '../../components/mascots'
import { Card } from '../../components/ui/card'
import { SubjectIcon } from '../../components/subject-icon'
import { GradeChip } from '../../components/ui/chip'
import './student-charts.css'
import './student-progress.css'
import { StudentHistory } from './student-history'
import { aggregateGrades, scoresBySubject, type studentRecord } from './student-record'

type RecordData = NonNullable<ReturnType<typeof studentRecord>>

export function StudentDetail({ record, teacher, client, refresh }: {
  record: RecordData
  teacher: boolean
  client: Backend
  refresh: () => Promise<boolean>
}) {
  const { overall, scores, history, classes } = record

  const classId = classes[0].id
  const contact = useStudentContact(client, teacher ? classId : undefined, record.id)
  const login = contact.result?.login
  const [mode, setMode] = useState<EditorMode>()
  const [busy, setBusy] = useState(false)
  const allowed = mode === 'name' ? login?.can_manage : login?.can_reset_password
  const actions = teacher && (login?.can_manage || login?.can_reset_password) ? (
    <div className="flex flex-wrap gap-2">
      {login.can_manage && (
        <Button variant="outline" className="max-sm:min-h-11" disabled={busy}
          aria-expanded={mode === 'name'} onClick={() => setMode(mode === 'name' ? undefined : 'name')}>
          <PencilSimpleIcon aria-hidden /> Edit name
        </Button>
      )}
      {login.can_reset_password && (
        <Button variant="outline" className="max-sm:min-h-11" disabled={busy}
          aria-expanded={mode === 'password'} onClick={() => setMode(mode === 'password' ? undefined : 'password')}>
          <KeyIcon aria-hidden /> Reset password
        </Button>
      )}
    </div>
  ) : null

  return (
    <div className="student-record grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" data-student-progress={!teacher || undefined}>
      <PageHeader action={actions} title={
        <span className="flex min-w-0 items-center gap-3 wrap-anywhere [&>svg]:shrink-0">
          <Mascot variant={record.avatar} size={44} />
          {record.name}
        </span>
      } />
      {teacher && mode && allowed && (
        <StudentEditor key={mode} client={client} classId={classId} studentId={record.id}
          studentName={record.name} loginEmail={login?.username} mode={mode} busy={busy} setBusy={setBusy}
          refresh={refresh} onClose={() => setMode(undefined)} />
      )}
      <Card className="record-grade" role="region" aria-labelledby="overall-grade">
        <div className="record-grade-main">
          <div className="record-ring">
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="35" />
              {overall && overall.percentage > 0 && (
                <circle cx="40" cy="40" r="35" pathLength="100"
                  strokeDasharray={overall.percentage + ' 100'} transform="rotate(-90 40 40)" />
              )}
            </svg>
            <strong>{overall?.grade ?? '\u2013'}</strong>
          </div>
          <div>
            <h2 id="overall-grade">Overall grade</h2>
            <p className="record-percentage">{overall ? overall.percentage + '%' : 'Not graded'}</p>
          </div>
          <dl className="record-grade-stats">
            <div>
              <dt>Marks earned</dt>
              <dd>{overall ? <>{record.earned} <span>/ {record.possible}</span></> : '\u2013'}</dd>
            </div>
            <div>
              <dt>Approved tests</dt>
              <dd>{scores.length}</dd>
            </div>
          </dl>
        </div>
      </Card>
      <Card className="record-chart" role="region" aria-labelledby="subject-performance">
        <header>
          <h2 id="subject-performance"><ChartLineUpIcon aria-hidden />Performance by subject</h2>
        </header>
        <div className="record-bars">
          {scores.length ? (
            <ul>
              {scoresBySubject(scores).map(([subject, rows]) => {
                const { earned, possible, overall: grade } = aggregateGrades(rows)
                if (!grade) return null
                return (
                  <li key={subject} className="flex items-center gap-3 py-3">
                    <SubjectIcon subject={subject} size={36} className="shrink-0" />
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      <h3 className="text-base leading-6 font-semibold tracking-tight">{subject}</h3>
                      <div className="text-[0.8125rem] leading-5 text-muted-foreground">
                        {earned} / {possible} marks &middot; {rows.length} {rows.length === 1 ? 'test' : 'tests'}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 @sm:flex-row @sm:items-center @sm:gap-3">
                      <strong className="text-lg leading-6 font-semibold tracking-tight">{grade.percentage}%</strong>
                      <span className="inline-flex w-9 justify-center"><GradeChip grade={grade.grade} /></span>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : <p className="py-3">No approved results yet.</p>}
        </div>
      </Card>
      <StudentHistory rows={history} multipleClasses={classes.length > 1} mobileFilters={!teacher} />
    </div>
  )
}
