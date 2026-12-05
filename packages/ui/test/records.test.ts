import { describe, expect, test } from 'bun:test'
import type { Filter } from '@platform/core'
import { asked, grouped, holds, operatorsFor, type Reading, senseOf } from '../src/data/records.ts'
import { wordsOf } from '../src/ui/words.ts'

type Row = { name: string; size: number | null; at: string; on: boolean; state: string }
const rows: Row[] = [
  { name: 'markets', size: 8192, at: '2026-11-01 10:00:00+00', on: true, state: 'active' },
  { name: 'advertisers', size: 40960, at: '2026-12-01', on: false, state: 'idle' },
  { name: 'tags', size: null, at: '2026-10-15', on: true, state: 'idle' },
  { name: 'Objectives', size: 512, at: '2026-11-20', on: true, state: 'idle in transaction' },
]
const readings: Reading<Row>[] = (['name', 'size', 'at', 'on', 'state'] as const).map((name) => ({
  name,
  value: (row) => row[name],
  text: (row) => wordsOf(row[name]),
}))
const none = { search: '', filter: { groups: [] }, sort: [] as string[] }
const names = (list: Row[]) => list.map((r) => r.name)

describe('rows already read', () => {
  test('a column’s sense is what every value in it says, and gives what may be asked', () => {
    expect(senseOf(rows.map((r) => r.size))).toBe('number')
    expect(senseOf(rows.map((r) => r.at))).toBe('date')
    expect(senseOf(rows.map((r) => r.on))).toBe('boolean')
    expect(senseOf(rows.map((r) => r.name))).toBe('text')
    expect(senseOf([null, undefined])).toBe('text')
    expect(operatorsFor('number')).toContain('gte')
    expect(operatorsFor('text')).toContain('contains')
    expect(operatorsFor('boolean')).not.toContain('gt')
  })

  test('the search finds words in any column, whatever their case', () => {
    expect(names(asked(rows, readings, { ...none, search: 'OBJ' }))).toEqual(['Objectives'])
    expect(names(asked(rows, readings, { ...none, search: 'idle in' }))).toEqual(['Objectives'])
  })

  test('conditions are asked as PostgreSQL would: numbers as numbers, empty as empty', () => {
    expect(holds('gt', 40960, '9000')).toBe(true)
    expect(holds('gt', 8192, '9000')).toBe(false)
    expect(holds('gt', null, '0')).toBe(false)
    expect(holds('is_null', null, undefined)).toBe(true)
    expect(holds('eq', true, 'true')).toBe(true)
    expect(holds('in', 'idle', 'active, idle')).toBe(true)
    expect(holds('not_in', 'idle', ['active'])).toBe(true)
    expect(holds('matches', 'idle in transaction', 'transaction idle')).toBe(true)
    expect(holds('lt', '2026-11-01', '2026-11-20')).toBe(true)
  })

  test('every group of a filter is asked; within one, all its conditions or any', () => {
    const all: Filter = {
      groups: [
        {
          any: false,
          conditions: [
            { column: 'state', op: 'starts_with', value: 'idle' },
            { column: 'size', op: 'not_null', value: null },
          ],
        },
      ],
    }
    expect(names(asked(rows, readings, { ...none, filter: all }))).toEqual([
      'advertisers',
      'Objectives',
    ])
    const any = { groups: [{ ...all.groups[0]!, any: true }] }
    expect(asked(rows, readings, { ...none, filter: any })).toHaveLength(4)
  })

  test('the sort is by each column in turn, either way, the empty after the rest going up and before them going down, as PostgreSQL has it', () => {
    expect(names(asked(rows, readings, { ...none, sort: ['-size'] }))).toEqual([
      'tags',
      'advertisers',
      'markets',
      'Objectives',
    ])
    expect(names(asked(rows, readings, { ...none, sort: ['on', 'name'] }))).toEqual([
      'advertisers',
      'markets',
      'Objectives',
      'tags',
    ])
  })

  test('the groups are the column’s words, in order, each with its rows', () => {
    const groups = grouped(rows, readings.find((r) => r.name === 'state')!)
    expect(groups.map((g) => [g.key, g.rows.length])).toEqual([
      ['active', 1],
      ['idle', 2],
      ['idle in transaction', 1],
    ])
  })
})
