import { useState } from 'react'
import { KeyIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import { Button } from '../../components/ui/button'
import { StudentEditor, type EditorMode } from './student-editor'
import { StudentHistory } from './student-history'
import { CaretRightIcon, ChartLineUpIcon, CheckCircleIcon, ExamIcon } from '@phosphor-icons/react'
import { ClassAvatar } from '../../components/class-avatar'
import { PageHeader } from '../../components/classroom'
import { Mascot } from '../../components/mascots'
import { Card } from '../../components/ui/card'
import type { Backend } from '../../data/backend'
import { StudentCharts } from './student-charts'
import { StudentContact, useStudentContact } from './student-contact'
import type { studentRecord } from './student-record'

type RecordData = NonNullable<ReturnType<typeof studentRecord>>

export function StudentDetail({ record, teacher, client, refresh }: {
  record: RecordData
  teacher: boolean
  client: Backend
  refresh: () => Promise<boolean>
}) {
  const { overall, scores, classes } = record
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
    <div className="student-record mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-5 [&_.page-heading]:mb-0">
      <PageHeader action={actions} title={
        <span className="flex min-w-0 items-center gap-3 wrap-anywhere [&>svg]:shrink-0">
          <Mascot variant={record.avatar} size={44} />
          {record.name}
        </span>
      } />
      {teacher && mode && allowed && (
        <Card className="px-5 py-4 [&_.people-inline-form]:mt-0">
          <StudentEditor key={mode} client={client} classId={classId} studentId={record.id}
            studentName={record.name} mode={mode} busy={busy} setBusy={setBusy}
            refresh={refresh} onClose={() => setMode(undefined)} />
        </Card>
      )}
      <Card className="record-grade" role="region" aria-label="Overall grade">
        <div className="record-grade-main">
          <div className="record-ring">
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="35" />
              {overall && overall.percentage > 0 && (
                <circle cx="40" cy="40" r="35" pathLength="100"
                  strokeDasharray={overall.percentage + ' 100'} transform="rotate(-90 40 40)" />
              )}
            </svg>
            <strong>{overall?.grade ?? '–'}</strong>
          </div>
          <div>
            <h2>Overall grade</h2>
            <p className="record-percentage">{overall ? overall.percentage + '%' : 'Not graded'}</p>
            <small>Based on approved marks</small>
          </div>
        </div>
        <dl className="record-totals">
          <div>
            <dt><ExamIcon aria-hidden />Marks earned</dt>
            <dd>{overall ? <>{record.earned} <span>/ {record.possible} marks</span></> : '–'}</dd>
          </div>
          <div>
            <dt><CheckCircleIcon aria-hidden />Approved tests</dt>
            <dd>{scores.length} <span>/ {record.history.length}</span></dd>
          </div>
        </dl>
      </Card>
      {scores.length > 0 ? <StudentCharts scores={scores} /> : record.history.length > 0 && (
        <Card className="flex-row items-center gap-3 px-5">
          <ChartLineUpIcon className="size-6 shrink-0 text-indigo-500" aria-hidden />
          <p>Performance charts will appear after the first approved result.</p>
        </Card>
      )}
      <Card className="record-details gap-0 py-0">
        {classes.map(group => {
          const content = <>
            <ClassAvatar name={group.name} />
            <div className="min-w-0 flex-1 wrap-anywhere">
              <h2 className="text-sm font-semibold">{group.name}</h2>
              {group.teachers.length > 0 && <p className="text-muted-foreground">
                {group.teachers.length === 1 ? 'Teacher' : 'Teachers'} · {group.teachers.join(', ')}
              </p>}
            </div>
          </>
          return teacher ? (
            <a key={group.id} href={'#/classes/' + group.id} className="flex items-center gap-3 px-5 py-4 text-foreground hover:bg-muted/40 focus-visible:-outline-offset-4">
              {content}<CaretRightIcon aria-hidden />
            </a>
          ) : <div key={group.id} className="flex items-center gap-3 px-5 py-4">{content}</div>
        })}
        {teacher && <div className="px-5 py-4">
          <StudentContact {...contact} />
        </div>}
      </Card>
      <StudentHistory rows={record.history} multipleClasses={classes.length > 1} />
    </div>
  )
}
