import { SubjectIcon } from '../../components/subject-icon'
import { GradeChip } from '../../components/ui/chip'
import { ChevronRight } from '../../components/icons'
import { Status } from '../../components/classroom'
import { useIsMobile } from '../../hooks/use-mobile'
import { gradeResult, marksStatus, sharedLabel, type Assignment } from '../../domain/classroom'
import '../classes/class-roster-table.css'
import './student.css'

type TestRow = {
  id: string
  title: string
  subject: string
  maximum: number
  assignment: Assignment
  href: string
  metadata?: string
}

export function studentTestRow(row: TestRow) {
  const { assignment, maximum } = row
  const approved = assignment.absent_at ? null : assignment.approved_marks
  return {
    ...row,
    status: marksStatus(assignment),
    marks: assignment.absent_at ? null : approved ?? assignment.submitted_marks,
    result: approved === null ? null : gradeResult(approved, maximum),
  }
}

/** The student's assignment list has a compact two-column reading order on phones. */
export function AssignedTestList({ rows }: { rows: ReturnType<typeof studentTestRow>[] }) {
  const mobile = useIsMobile()
  if (!mobile) return <StudentTestTable rows={rows} label="Assigned tests" />
  return (
    <ul aria-label="Assigned tests" className="my-test-list">
      {rows.map(({ id, title, href, subject, maximum, assignment, marks, result, status }) => (
        <li key={id}>
          <a href={href} className="my-test-row">
            <SubjectIcon subject={subject} size={26} />
            <span className="my-test-identity">
              <strong>{title}</strong>
              <small>{subject}{assignment.group_label && ` · ${sharedLabel(assignment)}`}</small>
            </span>
            <span className="my-test-outcome">
              {result ? <>
                <span className="sr-only">Approved result</span>
                <GradeChip grade={result.grade} label={result.grade + ' · ' + result.percentage + '%'} />
              </> : <Status label={status} />}
              {!assignment.absent_at && <small>{marks !== null && `${marks} / `}{maximum} marks</small>}
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export function StudentTestTable({ rows, label }: { rows: ReturnType<typeof studentTestRow>[]; label: string }) {
  return (
    <div className="class-roster">
      <table role="table" className="class-roster-table student-test-table" aria-label={label}>
        <colgroup>
          <col />
          <col className="class-roster-grade-column" />
          <col className="class-roster-metric-column" />
          <col className="class-roster-grade-column" />
          <col className="class-roster-action-column" />
        </colgroup>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">Test</th>
            <th role="columnheader" scope="col" className="class-roster-grade">Grade</th>
            <th role="columnheader" scope="col" className="class-roster-count">Marks</th>
            <th role="columnheader" scope="col" className="class-roster-count">Status</th>
            <th role="columnheader" scope="col" aria-label="Open test" />
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(({ id, title, subject, maximum, assignment, href, metadata, marks, result, status }) => {
            return (
              <tr role="row" key={id} className="class-roster-row" data-graded={!!result}>
                <th role="rowheader" scope="row" className="class-roster-student">
                  <a className="class-roster-profile" href={href}>
                    <SubjectIcon subject={subject} size={32} className="shrink-0" />
                    <span className="class-roster-identity">
                      <strong>{title}</strong>
                      <span className="class-roster-login">
                        {subject}{marks === null && ` · ${maximum} marks`}
                        {marks !== null && <span className="student-mobile-marks"><span> · </span>{marks} / {maximum} marks</span>}
                        {metadata && <span className="student-group"><span> · </span>{metadata}</span>}
                        {assignment.group_label && <span className="student-group"><span> · </span>{sharedLabel(assignment)}</span>}
                      </span>
                    </span>
                  </a>
                </th>
                <td role="cell" className="class-roster-grade">
                  {result && <GradeChip grade={result.grade} label={result.grade + ' · ' + result.percentage + '%'} />}
                </td>
                <td role="cell" className="class-roster-count">
                  {marks !== null && <>
                    <span className="roster-count-label">Marks </span>
                    {marks} <span className="text-muted-foreground">/ {maximum}</span>
                  </>}
                </td>
                <td role="cell" className="class-roster-count"><Status label={status} /></td>
                <td role="cell" className="text-muted-foreground"><ChevronRight size={16} aria-hidden="true" /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
