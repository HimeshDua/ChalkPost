import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src/', import.meta.url))

test('accordion triggers use the shared disclosure caret', async () => {
  const missing = []
  for (const file of await readdir(src, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.tsx')) continue
    const path = join(file.parentPath, file.name)
    const source = await readFile(path, 'utf8')
    const triggers = /<(summary|Collapsible\.Trigger|AccordionTrigger)\b[\s\S]*?<\/\1>/g
    for (const [trigger] of source.matchAll(triggers)) {
      if (!/<DisclosureCaret\b/.test(trigger)) missing.push(relative(src, path))
    }
  }
  assert.deepEqual(missing, [])
})
