import { test } from 'node:test'
import { equal } from 'node:assert/strict'
import { normalizeMarksEdit } from '../src/features/tests/marks-entry.ts'

test('marks editing supports zero, decimals, selection replacement and clearing', () => {
  for (const value of ['', '.', '0', '0.', '.5', '12.', '12.50', '10000'])
    equal(normalizeMarksEdit(value), value, value)
})

test('marks editing rejects a whole ambiguous paste instead of changing its value', () => {
  for (const value of ['abc', '1a2', '1e2', '12/20', ' 12 ', '12\n', '-2', '+2'])
    equal(normalizeMarksEdit(value), null, JSON.stringify(value))
})

test('marks editing allows at most one decimal point and two decimal places', () => {
  for (const value of ['1.2.3', '12.345', '..', '.123'])
    equal(normalizeMarksEdit(value), null, value)
})

test('a decimal comma keeps its numeric meaning while editing and pasting', () => {
  equal(normalizeMarksEdit('1,'), '1.')
  equal(normalizeMarksEdit('1,5'), '1.5')
  equal(normalizeMarksEdit(',5'), '.5')
  equal(normalizeMarksEdit('1,234'), null)
  equal(normalizeMarksEdit('1,2,3'), null)
})
