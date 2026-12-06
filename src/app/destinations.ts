import { studentPath } from '../features/classes/student-record.ts'
import { studentTestPath, teacherTestPath } from '../features/tests/test-link.ts'
import type { ClassroomData } from '../domain/classroom'

export type Destination = { label: string; href: string; context: string }

export function studentReviewRedirect(path: string, scoped: ClassroomData | null, teacher: boolean) {
  if (teacher || !path.endsWith('/review')) return null
  const assigned = scoped?.tests.find(test => teacherTestPath(test.id, true) === path)
  return assigned ? studentTestPath(assigned.id) : null
}

export function destinations(data: ClassroomData | null, teacher: boolean): Destination[] {
  const pages = [{ label: 'Profile', href: '/profile', context: 'Account' }]
  if (!data?.classes.length) return pages
  const { classes, tests } = data
  const classNames = new Map(classes.map(group => [group.id, group.name]))
  const students = new Map<string, { label: string; classes: string[] }>()
  if (teacher) {
    for (const member of data.memberships) {
      const name = classNames.get(member.class_id)
      if (member.role !== 'student' || !name) continue
      const student = students.get(member.user_id) ?? { label: member.display_name || 'Student', classes: [] }
      student.classes.push(name)
      students.set(member.user_id, student)
    }
  }
  return [
    {
      label: teacher ? 'Tests' : 'My tests',
      href: teacher ? '/tests' : '/my-tests',
      context: 'Workspace',
    },
    ...(teacher
      ? [
          { label: 'New test', href: '/tests/new', context: 'Create' },
          { label: 'Classes', href: '/classes', context: 'Workspace' },
          { label: 'Subject library', href: '/library', context: 'Materials' },
          { label: 'AI settings', href: '/providers', context: 'Providers' },
          ...classes.map(c => ({ label: c.name, href: '/classes/' + c.id, context: 'Roster' })),
        ]
      : [{ label: 'My progress', href: '/my-progress', context: 'Workspace' }]),
    ...pages,
    ...tests.map(t => ({
      label: t.title,
      href: teacher ? teacherTestPath(t.id, Boolean(t.published_at)) : studentTestPath(t.id),
      context: [classNames.get(t.class_id), t.subject, !t.published_at && 'Draft']
        .filter(Boolean)
        .join(' · '),
    })),
    ...Array.from(students, ([id, student]) => ({
      label: student.label,
      href: studentPath(id),
      context: 'Student · ' + student.classes.join(', '),
    })),
  ]
}

export function breadcrumbParents(route: string, pages: Destination[], data: ClassroomData | null) {
  const paths = route.startsWith('/students/') ? ['/classes'] : ['/' + route.split('/')[1]]
  if (route.startsWith('/students/') && pages.some(page => page.href === route)) {
    const memberships = data?.memberships.filter(m => m.role === 'student' && studentPath(m.user_id) === route)
    if (memberships?.length === 1) paths.push('/classes/' + memberships[0].class_id)
  }
  return paths.flatMap(path => pages.filter(page => page.href === path && path !== route))
}
