import { WorkspaceHeading } from '../components/workspace-heading'
import type { ReactNode } from 'react'
import type { ClassroomData } from '../domain/classroom'
import { studentPath } from '../features/classes/student-record'
import { duplicateTestId, studentTestPath, teacherTestPath } from '../features/tests/test-link'
import { ActionLink } from '../components/classroom'
import { PageState } from '../components/page-state'
import { Classes } from '../features/classes/classes'
import { TeacherTests } from '../features/tests/teacher-tests'
import { StudentTests } from '../features/tests/student-tests'
import { studentDashboard } from '../features/tests/student-dashboard'
import { OfflineStudentRecord } from '../features/classes/student-detail'
import { OfflineClassDetail } from './offline-class-detail'
import { OfflineTestSummary } from './offline-test-summary'

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid min-w-0 gap-5">
    <WorkspaceHeading className="text-2xl font-semibold tracking-tight wrap-anywhere" title={title} />
    {children}
  </section>
}
export function OfflineWorkspace({ data, userId, teacher, route, profileSettings, library, allowLocalDraft = true, loadedStudentRecord = false }: {
  data: ClassroomData | null; userId: string; teacher: boolean; route: string; profileSettings: ReactNode; library: ReactNode; allowLocalDraft?: boolean; loadedStudentRecord?: boolean
}) {
  const home = teacher ? '/tests' : '/my-tests'
  const back = <ActionLink href={'#' + home}>Back to tests</ActionLink>
  if (route === '/profile') return <Sheet title="Profile">{profileSettings}<p>Reconnect to edit your profile or password.</p></Sheet>
  if (route === '/library' && library) return <>{library}</>
  if (!data) return <PageState pose="wait" title="You’re offline" description="No classroom overview is saved on this device. Reconnect to open your class. For next time, you can enable offline reading in Profile." action={<ActionLink href="#/library">Open offline library</ActionLink>} />
  const tests = data.tests
  if (route === home) return teacher
    ? <TeacherTests data={data} offline allowLocalDraft={allowLocalDraft} />
    : <StudentTests assigned={studentDashboard(data, userId).assigned} />
  if (route === '/classes' && teacher) return <Classes data={data} offline />
  const group = teacher && data.classes.find(c => route === '/classes/' + c.id)
  if (group) return <OfflineClassDetail group={group} data={data} />
  const member = teacher ? data.memberships.find(m => m.role === 'student' && studentPath(m.user_id) === route) : undefined
  if (member && !loadedStudentRecord) {
    const rosterIds = new Set(data.memberships
      .filter(m => m.role === 'student' && m.user_id === member.user_id)
      .map(m => m.class_id))
    const rosters = data.classes.filter(c => rosterIds.has(c.id))
    const group = rosters.length === 1 ? rosters[0] : undefined
    return <PageState pose="wait" title={member.display_name || 'Student'}
      description="Reconnect to see this student’s results. Their name is still available in the saved roster."
      action={group
        ? <ActionLink href={'#/classes/' + group.id}>Back to class</ActionLink>
        : <ActionLink href="#/classes">Back to classes</ActionLink>} />
  }
  if (member || (!teacher && route === '/my-progress')) {
    return <OfflineStudentRecord data={data} id={member?.user_id ?? userId} teacher={teacher} />
  }
  const test = tests.find(t => (teacher ? teacherTestPath(t.id, !!t.published_at) : studentTestPath(t.id)) === route)
  if (test) {
    const own = data.assignments.find(a => a.test_id === test.id && a.student_id === userId)
    return <OfflineTestSummary test={test} assignment={own} />
  }
  if (teacher && ['/providers', '/library', '/tests/new'].includes(route.split('?')[0])) return <PageState pose="wait" title="Connection needed" description={
    route === '/providers' ? 'AI settings and key verification need a connection.' :
      route === '/library' ? 'Reconnect to manage subject materials.' :
      duplicateTestId(route) ? 'Reconnect to copy this test.' : 'Reconnect to create or assign a test.'
  } action={back} />
  return <PageState pose="search" title="Page unavailable offline" description="This link isn’t in the classroom overview on this device. Reconnect to check it." action={back} />
}
