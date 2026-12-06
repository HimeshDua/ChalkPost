// Only detail pages need other students' individual marks.
export function assignmentScope(path: string) {
  return /^\/(classes|students)\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path)
    || /^\/tests\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/review$/i.test(path)
    ? path : ''
}
