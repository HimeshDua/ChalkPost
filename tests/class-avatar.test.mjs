import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { classEmblems, classEmblemFor } from '../src/domain/class-avatar.ts'

test('renaming a class leaves its default and chosen emblems unchanged', () => {
  const group = { id: '91fd4c63-bdb4-4afd-b292-156f495cb291', name: 'Class A' }
  const renamed = { ...group, name: 'Class B' }
  const original = classEmblemFor(group.id)
  assert.equal(original, classEmblemFor(renamed.id, null))
  const choice = classEmblems.find(({ key }) => key !== original).key
  assert.equal(classEmblemFor(renamed.id, choice), choice)
})

test('an unknown stored value falls back to the default for that class', () => {
  assert.equal(classEmblemFor('example', '../invalid'), classEmblemFor('example'))
})

test('every selectable class emblem resolves to local SVG artwork', () => {
  assert.equal(new Set(classEmblems.map(item => item.key)).size, classEmblems.length)
  for (const { key } of classEmblems) {
    assert.equal(classEmblemFor('example', key), key)
    const art = readFileSync(new URL('../public/class-emblems/' + key + '.svg', import.meta.url), 'utf8')
    assert.match(art, /<svg\b/)
  }
})
