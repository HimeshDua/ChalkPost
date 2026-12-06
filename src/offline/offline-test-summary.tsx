import { PageHeader, Status } from '../components/classroom'
import { SubjectLabel } from '../components/subject-icon'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { GradeChip } from '../components/ui/chip'
import { gradeResult, marksStatus, sharedLabel, type Assignment, type TestSummary } from '../domain/classroom'

export function OfflineTestSummary({ test, assignment }: { test: TestSummary; assignment?: Assignment }) {
  const absent = assignment?.absent_at != null
  const marks = absent ? null : assignment?.approved_marks ?? assignment?.submitted_marks
  const approved = !absent && assignment?.approved_marks != null ? gradeResult(assignment.approved_marks, test.max_marks) : null
  return <div className="people-page student-workspace student-detail">
    <PageHeader title={test.title} description={<span className="student-test-meta flex flex-wrap items-center gap-x-4 gap-y-1">
      <SubjectLabel subject={test.subject} /><span>{test.max_marks} marks</span>
      {assignment?.group_label && <span>{sharedLabel(assignment)}</span>}
    </span>} />
    <div className="student-detail-content">
      <Card size="sm">
        <CardHeader><CardTitle><h2>{assignment ? 'Your marks' : 'Test overview'}</h2></CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Status label={assignment ? marksStatus(assignment) : test.published_at ? 'Assigned' : 'Draft'} />
          {marks != null && <span className="font-semibold">{marks} / {test.max_marks}</span>}
          {approved && <GradeChip grade={approved.grade} label={approved.grade + ' · ' + approved.percentage + '%'} />}
          {!assignment && test.published_at && <span>{test.reviewed_count} of {test.assignment_count} results reviewed</span>}
        </CardContent>
      </Card>
      <Card size="sm"><CardHeader>
        <CardTitle><h2>Test questions</h2></CardTitle>
        <CardDescription>Reconnect to read the questions. Only the test summary is saved on this device.</CardDescription>
      </CardHeader></Card>
    </div>
  </div>
}
