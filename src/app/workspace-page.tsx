import { StudentDetail } from '../features/classes/student-detail'
import { studentPath, studentRecord } from '../features/classes/student-record'
import { Dot } from '../components/dot'
import { Library } from '../features/library/library'
import { Providers } from '../features/ai/providers'
import { ClassDetail, Classes } from '../features/classes/classes'
import { TeacherTests } from '../features/tests/teacher-tests'
import { MarksReview } from '../features/tests/marks-review'
import { TestEditor } from '../features/tests/test-editor'
import { duplicateTestId, studentTestPath, teacherTestPath } from '../features/tests/test-link'
import { StudentTest, StudentTests } from '../features/tests/student-tests'
import type { Backend } from '../data/backend'
import type { ClassroomData } from '../domain/classroom'
import { ActionLink } from '../components/classroom'

export function WorkspacePage({
  client,
  data,
  route,
  teacher,
  userId,
  refresh,
}: {
  client: Backend
  data: ClassroomData
  route: string
  teacher: boolean
  userId: string
  refresh: () => Promise<boolean>
}) {
  if (route.startsWith('/students/') || route === '/my-progress') {
    const id = teacher
      ? data.memberships.find(m => m.role === 'student' && studentPath(m.user_id) === route)?.user_id
      : route === '/my-progress' ? userId : undefined
    const record = id && studentRecord(data, id, teacher)
    if (record) return <StudentDetail key={record.id} record={record} teacher={teacher} client={client} refresh={refresh} />
  }
  if (teacher) {
    if (route === '/library') return <Library client={client} />
    if (route === '/providers') return <Providers client={client} />
    if (route === '/tests') return <TeacherTests data={data} />
    if (route === '/classes') return <Classes data={data} />
    const group = data.classes.find(item => route === `/classes/${item.id}`)
    if (group)
      return <ClassDetail key={group.id} group={group} data={data} client={client} refresh={refresh} />
    if (route === '/tests/new')
      return <TestEditor key="new" userId={userId} client={client} data={data} refresh={refresh} />
    const copyId = duplicateTestId(route)
    const copyFrom = copyId ? data.tests.find(test => test.id === copyId) : undefined
    if (copyFrom)
      return <TestEditor key={'copy-' + copyFrom.id} copyFrom={copyFrom} userId={userId} client={client} data={data} refresh={refresh} />
    const test = data.tests.find(item => teacherTestPath(item.id, Boolean(item.published_at)) === route)
    if (test && !test.published_at) {
      return <TestEditor key={test.id} test={test} userId={userId} client={client} data={data} refresh={refresh} />
    }
    if (test?.published_at) {
      return <MarksReview key={test.id} test={test} client={client} data={data} refresh={refresh} />
    }
  } else {
    if (route === '/my-tests') return <StudentTests data={data} studentId={userId} />
    const test = data.tests.find(item => studentTestPath(item.id) === route)
    const assignment = data.assignments.find(
      item => item.student_id === userId && item.test_id === test?.id,
    )
    if (test && assignment) {
      return (
        <StudentTest
          key={test.id}
          test={test}
          assignment={assignment}
          client={client}
          refresh={refresh}
        />
      )
    }
  }
  return (
    <section className="workspace-message">
      <Dot pose="search" />
      <h1>Page unavailable</h1>
      <p>This link may be out of date or belong to another class.</p>
      <ActionLink href={teacher ? '#/tests' : '#/my-tests'}>Back to tests</ActionLink>
    </section>
  )
}
