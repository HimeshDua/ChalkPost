import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const src = fileURLToPath(new URL('../src/', import.meta.url))

test('app dropdowns use the shared themed controls', async () => {
  const violations = []
  for (const entry of await readdir(src, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.[jt]sx?$/.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    const name = relative(src, path).replaceAll('\\', '/')
    // This unused shadcn primitive ships with the component set.
    if (name === 'components/ui/native-select.tsx') continue
    const source = await readFile(path, 'utf8')
    if (/<(?:select|datalist)\b|\bNativeSelect\b|(?:from|import)\s*['"][^'"]*\/native-select['"]/.test(source)) violations.push(name)
  }
  assert.deepEqual(violations, [])
})
