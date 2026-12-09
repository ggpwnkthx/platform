import { describe, expect, test } from 'bun:test'
import type { Condition } from '@platform/core'
import type { Field } from '../src/data/records.ts'
import {
  begin,
  chosen,
  choices,
  listed,
  quantifierWord,
  quantifiers,
  typed,
  written,
} from '../src/data/toolbar/filter.ts'

const name: Field = {
  name: 'name',
  label: 'Name',
  operators: ['eq', 'neq', 'is_null', 'not_null', 'contains'],
}
const tags: Field = {
  name: 'tags',
  label: 'Tags',
  operators: ['has_any', 'has_none', 'has_all'],
  reach: {
    target: { schema: 'audiences', table: 'tags' },
    many: true,
    fields: [
      { name: 'title', label: 'Title', operators: ['eq', 'contains'] },
      { name: 'position', label: 'Position', operators: ['eq', 'gt'] },
    ],
  },
}
const section: Field = {
  name: 'section_id',
  label: 'Section',
  operators: ['eq', 'neq', 'is_null', 'not_null'],
  reach: {
    target: { schema: 'newsroom', table: 'sections', column: 'id' },
    many: false,
    fields: [{ name: 'name', label: 'Name', operators: ['eq', 'contains'] }],
  },
}
const fields = [name, tags, section]
const offered = choices(fields)

describe('what a filter may ask of a relation', () => {
  test('a relation is offered, and then the columns of the rows it reaches', () => {
    expect(offered.map((one) => [one.field.name, one.inner?.name ?? null])).toEqual([
      ['name', null],
      ['tags', null],
      ['tags', 'title'],
      ['tags', 'position'],
      ['section_id', null],
      ['section_id', 'name'],
    ])
  })

  test('a condition asks of the column it names, or of the column of the rows it reaches', () => {
    const keys: Condition = { column: 'tags', op: 'has_any', value: ['x'] }
    expect(chosen(offered, keys)?.inner).toBeUndefined()
    const own: Condition = {
      column: 'tags',
      op: 'has_any',
      value: null,
      where: { column: 'title', op: 'contains', value: 'sofa' },
    }
    expect(chosen(offered, own)?.inner?.name).toBe('title')
    // A column of the rows it reaches that is not offered leaves the condition as it is:
    // it is shown as the relation itself until it is changed.
    const gone: Condition = { ...own, where: { column: 'colour', op: 'eq', value: 'red' } }
    expect(chosen(offered, gone)?.inner).toBeUndefined()
    expect(chosen(offered, { column: 'nothing', op: 'eq', value: 'x' })).toBeUndefined()
  })

  test('a new condition asks the first of what may be asked, and holds no value yet', () => {
    expect(begin({ field: name })).toEqual({ column: 'name', op: 'eq', value: '' })
    expect(begin({ field: tags, inner: tags.reach!.fields[1]! })).toEqual({
      column: 'tags',
      op: 'has_any',
      value: null,
      where: { column: 'position', op: 'eq', value: '' },
    })
  })

  test('a row linked to many is held to one, none or only those rows; one row to it or none', () => {
    expect(quantifiers(tags)).toEqual(['has_any', 'has_none', 'has_all'])
    expect(quantifiers(section)).toEqual(['has_any', 'has_none'])
    expect(quantifierWord(tags, 'has_any')).toBe('has a row whose')
    expect(quantifierWord(tags, 'has_none')).toBe('has no row whose')
    expect(quantifierWord(tags, 'has_all')).toBe('has only rows whose')
    expect(quantifierWord(section, 'has_any')).toBe('points at a row whose')
    expect(quantifierWord(section, 'has_none')).toBe('points at no row whose')
  })
})

describe('what a value box holds', () => {
  test('a condition of several values is written with commas between them', () => {
    expect(listed('has_any')).toBe(true)
    expect(listed('in')).toBe(true)
    expect(listed('not_in')).toBe(true)
    expect(listed('eq')).toBe(false)
    expect(typed('in', 'sofa, families ,')).toEqual(['sofa', 'families', ''])
    expect(typed('contains', 'sofa, families')).toBe('sofa, families')
    expect(written(['sofa', 'families'])).toBe('sofa, families')
    expect(written('sofa')).toBe('sofa')
    expect(written(null)).toBe('')
  })
})
