import type { Class, ClassroomData } from '../domain/classroom'
import { ClassAvatar } from '../components/class-avatar'
import { Mascot } from '../components/mascots'
import { WorkspaceHeading } from '../components/workspace-heading'
import { ActivityStats } from '../components/activity-stats'
import { Card } from '../components/ui/card'
import { Chip } from '../components/ui/chip'
import { RecordTabs as Tabs } from '../components/ui/record-tabs'
import { TeacherTests } from '../features/tests/teacher-tests'
import { studentPath } from '../features/classes/student-record'

export function OfflineClassDetail({ group, data }: { group: Class; data: ClassroomData }) {
  const students = data.memberships.filter(member => member.class_id === group.id && member.role === 'student')
  const tests = data.tests.filter(test => test.class_id === group.id)
  const profiles = new Map(data.profiles.map(profile => [profile.user_id, profile.avatar_key]))
  return <section className="people-page class-detail min-w-0">
    <div className="mb-5 flex min-w-0 items-center gap-3">
      <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />
      <div className="min-w-0">
        <WorkspaceHeading title={group.name} className="text-2xl font-semibold wrap-anywhere" />
        <p className="text-sm text-muted-foreground">{students.length} {students.length === 1 ? 'student' : 'students'}</p>
      </div>
    </div>
    <ActivityStats label="Saved class activity" items={[
      ['students', students.length], ['assigned', tests.filter(test => test.published_at).length],
      ['review', tests.reduce((total, test) => total + test.pending_count, 0)],
    ]} />
    <Tabs.Root defaultValue="students">
      <Tabs.List aria-label="Class records">
        <Tabs.Tab value="students">Students <Chip label={String(students.length)} /></Tabs.Tab>
        <Tabs.Tab value="tests">Tests <Chip label={String(tests.length)} /></Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="students">
        <Card className="mt-4 gap-0">
          {students.length ? <ul className="divide-y" aria-label="Saved class roster">{students.map(member => <li key={member.user_id}>
            <a href={'#' + studentPath(member.user_id)} className="flex min-h-16 min-w-0 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2">
              <Mascot variant={profiles.get(member.user_id)} size={32} />
              <span className="min-w-0 font-medium wrap-anywhere">{member.display_name || 'Student'}</span>
            </a>
          </li>)}</ul> : <p className="p-5 text-muted-foreground">No students in this saved roster.</p>}
        </Card>
      </Tabs.Panel>
      <Tabs.Panel value="tests">
        <div className="mt-4"><TeacherTests data={{ ...data, classes: [group], tests }} offline allowLocalDraft={false} /></div>
      </Tabs.Panel>
    </Tabs.Root>
  </section>
}
