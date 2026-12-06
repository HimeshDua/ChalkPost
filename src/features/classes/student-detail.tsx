import type { ClassroomData } from '../../domain/classroom'
import { useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/button'
import type { Backend } from '../../data/backend'
import { StudentEditor, type EditorMode } from './student-editor'
import { useStudentContact } from './student-contact'
import { RecordTabs as Tabs } from '../../components/ui/record-tabs'
import { StatCard } from './class-performance'
import { ApprovedResultsRing, RecentScoreBars } from '../tests/test-stats'
import { Empty, PageHeader } from '../../components/classroom'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { Mascot } from '../../components/mascots'
import { Card } from '../../components/ui/card'
import { SubjectIcon } from '../../components/subject-icon'
import { Chip, GradeChip } from '../../components/ui/chip'
import './student-charts.css'
import './student-progress.css'
import { StudentHistory } from './student-history'
import { aggregateGrades, scoresBySubject, studentRecord } from './student-record'

type RecordData = NonNullable<ReturnType<typeof studentRecord>>

export function StudentDetail({ record, teacher, client, refresh }: {
  record: RecordData
  teacher: boolean
  client: Backend
  refresh: () => Promise<boolean>
}) {
  const classId = record.classes[0].id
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

  return <StudentRecordView record={record} teacher={teacher} actions={actions} controls={<>
      {teacher && contact.result?.failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Couldn’t load student account controls.
          <Button variant="outline" onClick={contact.retry}>Try again</Button>
        </div>
      )}
      {teacher && mode && allowed && (
        <StudentEditor key={mode} client={client} classId={classId} studentId={record.id}
          studentName={record.name} loginEmail={login?.username} mode={mode} busy={busy} setBusy={setBusy}
          refresh={refresh} onClose={() => setMode(undefined)} />
      )}
  </>} />
}

export function OfflineStudentRecord({ data, id, teacher }: { data: ClassroomData; id: string; teacher: boolean }) {
  const record = studentRecord(data, id, teacher)
  return record ? <StudentRecordView record={record} teacher={teacher} />
    : <Empty title="No saved progress" description="Reconnect to load this student’s results." />
}

function StudentRecordView({ record, teacher, actions, controls }: {
  record: RecordData; teacher: boolean; actions?: ReactNode; controls?: ReactNode
}) {
  const { overall, scores, history, classes } = record
  const subjects = scoresBySubject(scores)
  return (
    <div className="student-record grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" data-view={teacher ? 'teacher' : 'student'}>
      {teacher ? <PageHeader action={actions} title={
        <span className="flex min-w-0 items-center gap-3 wrap-anywhere [&>svg]:shrink-0">
          <Mascot variant={record.avatar} size={44} />
          {record.name}
        </span>
      } /> : <h1 className="sr-only">My progress</h1>}
      {controls}
      <section className="class-stats" aria-label="Overall performance">
        {!teacher && (
          <div className="@min-[37rem]:hidden">
            <Card>
              {overall ? (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-sm font-semibold">Overall grade</h2>
                    <p className="text-sm leading-5 text-muted-foreground wrap-anywhere">
                      {record.earned} / {record.possible} marks · <span className="inline-block">{scores.length} approved {scores.length === 1 ? 'test' : 'tests'}</span>
                    </p>
                  </div>
                  <div className="grid justify-items-end gap-1">
                    <GradeChip grade={overall.grade} size="summary" />
                    <span className="text-sm text-muted-foreground">{overall.percentage}%</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-1 px-4">
                  <h2 className="text-sm font-semibold">No grade yet</h2>
                  <p className="text-sm text-muted-foreground">Your grade will appear after your first approved result.</p>
                </div>
              )}
            </Card>
          </div>
        )}
        <div className={teacher ? undefined : 'hidden @min-[37rem]:block'}>
          <div className="class-stats-grid">
            <StatCard title="Overall grade" value={overall ? <>{overall.grade}<small> · {overall.percentage}%</small></> : 'Not graded'}
              detail={<p>The grade uses total marks earned across approved tests, weighted by each test’s maximum marks.</p>} />
            <StatCard title="Marks earned" value={overall ? <>{record.earned}<small> / {record.possible}</small></> : 'No marks yet'}
              detail={<p>Only approved marks count towards this total. The bars show percentages for the latest six approved tests, oldest first.</p>}>
              <RecentScoreBars scores={scores} />
            </StatCard>
            <StatCard title="Approved results" value={<>{scores.length}<small> of {history.length}</small></>}
              detail={<p>Tests with approved marks out of all assigned tests, including absences.</p>}>
              <ApprovedResultsRing value={scores.length} total={history.length} />
            </StatCard>
          </div>
        </div>
      </section>
      <Tabs.Root defaultValue="tests" variant="progress">
        <Tabs.List aria-label="Progress">
          <Tabs.Tab value="tests">Test history <Chip label={String(history.length)} /></Tabs.Tab>
          <Tabs.Tab value="subjects">Subjects <Chip label={String(subjects.length)} /></Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="tests" keepMounted>
          <StudentHistory rows={history} multipleClasses={classes.length > 1} />
        </Tabs.Panel>
        <Tabs.Panel value="subjects">
          {!subjects.length ? <Empty pose="sleep" title="No approved results yet"
            description="Subject grades will appear when a teacher approves marks." /> : (
            <div className="class-roster">
              <table role="table" className="class-roster-table progress-subjects" aria-label="Approved results by subject">
                <colgroup><col /><col className="class-roster-grade-column" /><col className="class-roster-metric-column" /></colgroup>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">Subject</th>
                    <th role="columnheader" scope="col">Grade</th>
                    <th role="columnheader" scope="col" className="class-roster-count">Marks</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">{subjects.map(([subject, rows]) => {
                  const { earned, possible, overall: grade } = aggregateGrades(rows)
                  return (
                    <tr role="row" key={subject} className="class-roster-row">
                      <th role="rowheader" scope="row" className="class-roster-student">
                        <div className="flex min-h-11 items-center gap-2">
                          <SubjectIcon subject={subject} size={32} className="shrink-0" />
                          <span className="class-roster-identity">
                            <strong>{subject}</strong>
                            <span className="class-roster-login">{rows.length} {rows.length === 1 ? 'test' : 'tests'}
                              <span className="subject-mobile-marks"> · {earned} / {possible} marks</span>
                            </span>
                          </span>
                        </div>
                      </th>
                      <td role="cell" className="class-roster-grade">{grade ? <GradeChip grade={grade.grade} label={grade.grade + ' · ' + grade.percentage + '%'} /> : 'No grade'}</td>
                      <td role="cell" className="class-roster-count">{earned} / {possible}</td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          )}
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  )
}
