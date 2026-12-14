import { describe, expect, test } from 'bun:test'
import { block } from '../src/data/block.ts'
import { conditionWords, sortWords } from '../src/data/toolbar/said.ts'
import type { Field } from '../src/data/records.ts'
import { grouped, wordsOf } from '../src/ui/words.ts'

describe('what a spreadsheet pastes', () => {
  test('is lines of cells, a tab between the cells of a line', () => {
    expect(block('A\tB\nC\tD')).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ])
    expect(block('one')).toEqual([['one']])
    expect(block('')).toEqual([['']])
    // A spreadsheet ends what it copies with a line break: that is not a line of its own.
    expect(block('A\tB\r\nC\tD\r\n')).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ])
  })

  test('keeps a cell that holds a tab, a line break or a quote of its own', () => {
    expect(block('"a\tb"\tc\n"two\nlines"\t"say ""hi"""')).toEqual([
      ['a\tb', 'c'],
      ['two\nlines', 'say "hi"'],
    ])
    // A quote that does not open a cell is a quote of the text.
    expect(block('5" pipe\tb')).toEqual([['5" pipe', 'b']])
  })

  test('an empty cell is a cell, and the last line keeps its empty cells', () => {
    expect(block('A\t\tC')).toEqual([['A', '', 'C']])
    expect(block('A\n\nB')).toEqual([['A'], [''], ['B']])
  })
})

describe('a number as it is read', () => {
  test('gathers its thousands and keeps what it has after the point', () => {
    expect(grouped(3000000)).toBe('3,000,000')
    expect(grouped('18.00')).toBe('18.00')
    expect(grouped('12.3456')).toBe('12.3456')
    expect(grouped(-1234.5)).toBe('-1,234.5')
  })

  test('leaves alone what is not a plain number, or too long to be read as one', () => {
    expect(grouped('1e21')).toBe('1e21')
    expect(grouped('12 34')).toBe('12 34')
    expect(grouped('123456789012345678')).toBe('123456789012345678')
    expect(grouped(null)).toBe('')
    // What it is, is not changed: the words of it are the number itself.
    expect(wordsOf('18.00')).toBe('18.00')
  })
})

const name: Field = { name: 'name', label: 'Name', operators: ['eq', 'contains'] }
const cpm: Field = { name: 'cpm', label: 'CPM', operators: ['eq', 'gt'], input: 'number' }
const at: Field = { name: 'starts_at', label: 'Starts at', operators: ['eq'], input: 'moment' }
const tenants: Field = {
  name: 'tenants',
  label: 'Tenants',
  operators: ['has_any'],
  reach: {
    target: { schema: 'campaigns', table: 'tenants' },
    many: true,
    fields: [{ name: 'title', label: 'Title', operators: ['eq'] }],
  },
}

describe('what a list is held to, in words', () => {
  test('a condition is its column, what is asked of it, and its values', () => {
    expect(conditionWords({ column: 'name', op: 'contains', value: 'quill' }, [name])).toBe(
      'Name contains quill'
    )
    expect(conditionWords({ column: 'cpm', op: 'gt', value: 12.5 }, [name, cpm])).toBe(
      'CPM is more than 12.5'
    )
    expect(conditionWords({ column: 'name', op: 'is_null', value: null }, [name])).toBe(
      'Name is empty'
    )
    expect(conditionWords({ column: 'name', op: 'in', value: ['a', 'b'] }, [name])).toBe(
      'Name is one of a, b'
    )
  })

  test('a condition on the rows a relation reaches says what it asks of them', () => {
    const cond = {
      column: 'tenants',
      op: 'has_any' as const,
      value: null,
      where: { column: 'title', op: 'eq' as const, value: 'Northwind' },
    }
    expect(conditionWords(cond, [tenants])).toBe('Tenants has a row whose Title is Northwind')
  })

  test('a key is called by the name of the row it points at', () => {
    const cond = { column: 'tenants', op: 'has_any' as const, value: ['7'] }
    expect(conditionWords(cond, [tenants], { 'tenants:7': 'Northwind' })).toBe(
      'Tenants has any of Northwind'
    )
  })

  test('an order is the columns it is by, and which way round', () => {
    expect(sortWords(['name'], [name, cpm])).toBe('Name')
    expect(sortWords(['-starts_at'], [name, at])).toBe('Starts at (newest first)')
    expect(sortWords(['starts_at'], [name, at])).toBe('Starts at (oldest first)')
    expect(sortWords(['-cpm'], [name, cpm])).toBe('CPM (descending)')
    expect(sortWords(['name', '-cpm'], [name, cpm])).toBe('Name, then CPM (descending)')
    expect(sortWords([], [name])).toBe('')
  })
})
