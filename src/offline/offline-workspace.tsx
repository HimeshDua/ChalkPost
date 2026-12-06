import { WorkspaceHeading } from '../components/workspace-heading'
import type { ReactNode } from 'react'
import type { ClassroomData, TestSummary } from '../domain/classroom'
import { marksStatus } from '../domain/classroom'
import { studentPath } from '../features/classes/student-record'
import { duplicateTestId, studentTestPath, teacherTestPath } from '../features/tests/test-link'
import { ActionLink } from '../components/classroom'
import { PageState } from '../components/page-state'
import { ClassAvatar } from '../components/class-avatar'

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid min-w-0 gap-5">
    <WorkspaceHeading className="text-2xl font-semibold tracking-tight wrap-anywhere" title={title} />
    {children}
  </section>
}
function ReadList({ rows, empty }: { rows: { key: string; title: string; detail?: string; href?: string; icon?: ReactNode }[]; empty: string }) {
  if (!rows.length) return <p className="text-muted-foreground">{empty}</p>
  return <ul className="divide-y border-y">{rows.map(row => {
    const content = <>{row.icon}<span className="grid min-w-0 gap-1"><strong className="font-medium wrap-anywhere">{row.title}</strong>
      {row.detail && <span className="text-sm text-muted-foreground wrap-anywhere">{row.detail}</span>}</span></>
    return <li key={row.key}>{row.href
      ? <a href={'#' + row.href} className="flex min-h-12 items-center gap-3 rounded-sm px-1 py-3 hover:bg-muted focus-visible:outline-2">{content}</a>
      : <div className="flex items-center gap-3 py-3">{content}</div>}</li>
  })}</ul>
}

export function OfflineWorkspace({ data, userId, teacher, route, profileSettings, library }: {
  data: ClassroomData | null; userId: string; teacher: boolean; route: string; profileSettings: ReactNode; library: ReactNode
}) {
  const home = teacher ? '/tests' : '/my-tests'
  const back = <ActionLink href={'#' + home}>Back to tests</ActionLink>
  if (route === '/profile') return <Sheet title="Profile">{profileSettings}<p>Reconnect to edit your profile or password.</p></Sheet>
  if (route === '/library' && teacher && library) return <>{library}</>
  if (!data) return <PageState pose="wait" title="You’re offline" description="No classroom overview is saved on this device. Reconnect to open your class. For next time, you can enable offline reading in Profile." />
  const tests = data.tests
  const testRow = (t: TestSummary) => ({
    key: t.id, title: t.title, detail: t.subject + (t.published_at ? '' : ' · Draft'),
    href: teacher ? teacherTestPath(t.id, Boolean(t.published_at)) : studentTestPath(t.id),
  })
  if (route === home) return <Sheet title={teacher ? 'Tests' : 'My tests'}>{teacher && <div><ActionLink href="#/tests/new">Write a local draft</ActionLink></div>}<ReadList rows={tests.map(testRow)} empty="No tests in this saved overview." /></Sheet>
  if (route === '/classes' && teacher) return <Sheet title="Classes"><ReadList empty="No saved classes." rows={data.classes.map(group => ({
    key: group.id, title: group.name, href: '/classes/' + group.id, icon: <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />,
  }))} /></Sheet>
  const group = teacher && data.classes.find(c => route === '/classes/' + c.id)
  if (group) return <Sheet title={group.name}>
    <h2 className="font-semibold">Students</h2><ReadList empty="No students in this saved roster." rows={data.memberships.filter(m => m.class_id === group.id && m.role === 'student').map(m => ({
      key: m.user_id, title: m.display_name || 'Student', href: studentPath(m.user_id),
    }))} />
    <h2 className="font-semibold">Tests</h2><ReadList empty="No saved tests for this class." rows={tests.filter(t => t.class_id === group.id).map(testRow)} />
  </Sheet>
  const member = teacher ? data.memberships.find(m => m.role === 'student' && studentPath(m.user_id) === route) : undefined
  if (member || (!teacher && route === '/my-progress')) {
    const student = member?.user_id ?? userId
    return <Sheet title={member?.display_name || 'My progress'}><ReadList empty="No individual results in this overview. Reconnect to see the latest marks." rows={data.assignments.filter(a => a.student_id === student).flatMap(a => {
      const t = tests.find(t => t.id === a.test_id)
      return t ? [{ ...testRow(t), detail: marksStatus(a) + (a.approved_marks === null ? '' : ' · ' + a.approved_marks + ' / ' + t.max_marks) }] : []
    })} /></Sheet>
  }
  const test = tests.find(t => (teacher ? teacherTestPath(t.id, !!t.published_at) : studentTestPath(t.id)) === route)
  if (test) {
    const own = data.assignments.find(a => a.test_id === test.id && a.student_id === userId)
    return <Sheet title={test.title}><ReadList empty="" rows={[
      { key: 'subject', title: 'Subject', detail: test.subject },
      { key: 'marks', title: 'Total marks', detail: String(test.max_marks) },
      ...(own ? [{ key: 'result', title: marksStatus(own), detail: own.approved_marks === null ? undefined : String(own.approved_marks) + ' / ' + test.max_marks }] : []),
    ]} /><p className="text-muted-foreground">Reconnect to open the full test or change marks.</p></Sheet>
  }
  if (teacher && ['/providers', '/library', '/tests/new'].includes(route.split('?')[0])) return <PageState pose="wait" title="Connection needed" description={
    route === '/providers' ? 'AI settings and key verification need a connection.' :
      route === '/library' ? 'Reconnect to manage subject materials.' :
      duplicateTestId(route) ? 'Reconnect to copy this test.' : 'Reconnect to create or assign a test.'
  } action={back} />
  return <PageState pose="search" title="Page unavailable offline" description="This link isn’t in the classroom overview on this device. Reconnect to check it." action={back} />
}
