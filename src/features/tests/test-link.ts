export function teacherTestPath(testId: string, published: boolean) {
  return '/tests/' + encodeURIComponent(testId) + (published ? '/review' : '/edit')
}

export function duplicateTestPath(testId: string) {
  return '/tests/new?copy=' + encodeURIComponent(testId)
}

export function duplicateTestId(route: string) {
  if (!route.startsWith('/tests/new?')) return null
  return new URLSearchParams(route.slice('/tests/new?'.length)).get('copy') || null
}

export function studentTestPath(testId: string) {
  return '/my-tests/' + encodeURIComponent(testId)
}

export function studentTestLink(page: string, testId: string) {
  const url = new URL(page)
  url.search = ''
  url.hash = studentTestPath(testId)
  return url.href
}

export function isLocalPreview(hostname: string) {
  return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.')
}
