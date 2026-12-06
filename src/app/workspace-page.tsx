import { TeacherTests } from '../features/tests/teacher-tests'
import { StudentTest, StudentTests } from '../features/tests/student-tests'
import type { studentDashboard } from '../features/tests/student-dashboard'
import { lazy, Suspense } from 'react'
import { WorkspaceSkeleton } from './workspace-skeleton'
import { Button } from '../components/ui/button'
import { TestDetail } from './test-detail'
import { studentPath, studentRecord } from '../features/classes/student-record'
import { PageState } from '../components/page-state'
import { duplicateTestId, studentTestPath, teacherTestPath } from '../features/tests/test-link'
import type { Backend } from '../data/backend'
import type { ClassroomData } from '../domain/classroom'
import { ActionLink } from '../components/classroom'

function routeUnavailable() {
  return { default: () => (
    <section role="alert">
      <p>This page couldn’t load. Check your connection and reload.</p>
      <Button variant="outline" onClick={() => window.location.reload()}>Reload</Button>
    </section>
  ) }
}

const StudentDetail = lazy(() => import('../features/classes/student-detail').then(m => ({ default: m.StudentDetail }), routeUnavailable))
const Library = lazy(() => import('../features/library/library').then(m => ({ default: m.Library }), routeUnavailable))
const Providers = lazy(() => import('../features/ai/providers').then(m => ({ default: m.Providers }), routeUnavailable))
const ClassDetail = lazy(() => import('../features/classes/classes').then(m => ({ default: m.ClassDetail }), routeUnavailable))
const Classes = lazy(() => import('../features/classes/classes').then(m => ({ default: m.Classes }), routeUnavailable))
const MarksReview = lazy(() => import('../features/tests/marks-review').then(m => ({ default: m.MarksReview }), routeUnavailable))
const TestEditor = lazy(() => import('../features/tests/test-editor').then(m => ({ default: m.TestEditor }), routeUnavailable))

export function WorkspacePage(props: Parameters<typeof RouteContent>[0]) {
  return (
    <Suspense fallback={<WorkspaceSkeleton route={props.route} />}>
      <RouteContent {...props} />
    </Suspense>
  )
}

function RouteContent({
  client,
  data,
  dashboard,
  route,
  teacher,
  offline = false,
  userId,
  refresh,
}: {
  client: Backend
  data: ClassroomData
  dashboard: ReturnType<typeof studentDashboard> | null
  route: string
  teacher: boolean
  offline?: boolean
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
    if (route === '/library') return <Library client={client} userId={userId} />
    if (route === '/providers') return <Providers client={client} />
    if (route === '/tests') return <TeacherTests data={data} />
    if (route === '/classes') return <Classes data={data} />
    const group = data.classes.find(item => route === `/classes/${item.id}`)
    if (group)
      return <ClassDetail key={group.id} group={group} data={data} client={client} refresh={refresh} />
    if (route === '/tests/new')
      return <TestEditor offline={offline} key="new" userId={userId} client={client} data={data} refresh={refresh} />
    const copyId = duplicateTestId(route)
    const copyFrom = copyId ? data.tests.find(test => test.id === copyId) : undefined
    if (copyFrom) {
      return <TestDetail key={route} client={client} summary={copyFrom}>{detail => (
        <TestEditor key={'copy-' + copyFrom.id} copyFrom={detail} userId={userId} client={client} data={data} refresh={refresh} />
      )}</TestDetail>
    }
    const test = data.tests.find(item => teacherTestPath(item.id, Boolean(item.published_at)) === route || teacherTestPath(item.id, false) === route)
    if (test && teacherTestPath(test.id, false) === route) {
      return <TestDetail key={route} client={client} summary={test}>{detail => (
        <TestEditor key={test.id} test={detail} userId={userId} client={client} data={data} refresh={refresh} />
      )}</TestDetail>
    }
    if (test?.published_at) {
      return <TestDetail key={route} client={client} summary={test}>{detail => (
        <MarksReview key={test.id} test={detail} client={client} data={data} refresh={refresh} />
      )}</TestDetail>
    }
  } else {
    if (route === '/my-tests' && dashboard) return <StudentTests assigned={dashboard.assigned} />
    const test = data.tests.find(item => studentTestPath(item.id) === route)
    const assignment = data.assignments.find(
      item => item.student_id === userId && item.test_id === test?.id,
    )
    if (test && assignment) {
      return (
        <TestDetail key={route} client={client} summary={test}>{detail => (
          <StudentTest key={assignment.submitted_at ?? assignment.submitted_marks ?? 'unsubmitted'} test={detail} assignment={assignment} client={client} refresh={refresh} />
        )}</TestDetail>
      )
    }
  }
  return (
    <PageState pose="search" title="Page not found" description="This link may be out of date or belong to another class."
      action={<ActionLink href={teacher ? '#/tests' : '#/my-tests'}>Back to tests</ActionLink>} />
  )
}
