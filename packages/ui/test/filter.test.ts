import { describe, expect, test } from 'bun:test'
import type { Condition } from '@platform/core'
import type { Field } from '../src/data/records.ts'
import {
  askedOf,
  asking,
  begin,
  editorOf,
  mayFollow,
  keyOf,
  listed,
  made,
  quantifierWord,
  quantifiers,
  turned,
  ways,
  wayOf,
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
const unit: Field = {
  name: 'unit',
  label: 'Unit',
  operators: ['eq', 'neq', 'is_null', 'not_null', 'in', 'not_in'],
  choices: ['days', 'weeks', 'months'],
}
const visits: Field = {
  name: 'visits',
  label: 'Visits',
  operators: ['eq', 'neq', 'is_null', 'not_null', 'gt', 'gte', 'lt', 'lte'],
  input: 'number',
}
const way = (field: Field, value: string) => ways(field).find((one) => one.value === value)!

describe('what a filter may ask of a relation', () => {
  test('a column is asked by its own operators, and a relation of the rows it reaches too', () => {
    expect(ways(name).map((one) => one.value)).toEqual([
      'eq',
      'neq',
      'is_null',
      'not_null',
      'contains',
    ])
    expect(ways(tags).map((one) => one.value)).toEqual([
      'has_any',
      'has_none',
      'has_all',
      'whose:has_any',
      'whose:has_none',
      'whose:has_all',
    ])
    // A column points at one row: it is that row or none.
    expect(ways(section).map((one) => one.value)).toEqual([
      'eq',
      'neq',
      'is_null',
      'not_null',
      'whose:has_any',
      'whose:has_none',
    ])
    // A relation whose rows hold nothing the reader may ask of is asked of its keys alone.
    const bare: Field = { ...tags, reach: { ...tags.reach!, fields: [] } }
    expect(ways(bare).some((one) => one.reached)).toBe(false)
  })

  test('a condition says which way it asks', () => {
    const keys: Condition = { column: 'tags', op: 'has_any', value: ['x'] }
    expect(wayOf(keys)).toBe('has_any')
    const own: Condition = {
      column: 'tags',
      op: 'has_any',
      value: null,
      where: { column: 'title', op: 'contains', value: 'sofa' },
    }
    expect(wayOf(own)).toBe('whose:has_any')
  })

  test('a new condition asks the first of what may be asked, and holds no value yet', () => {
    expect(begin(name)).toEqual({ column: 'name', op: 'eq', value: '' })
    expect(begin(tags)).toEqual({ column: 'tags', op: 'has_any', value: [] })
  })

  test('a relation turned to what its rows hold asks of the column they are named by', () => {
    const keys: Condition = { column: 'tags', op: 'has_any', value: ['x'] }
    const own = turned(tags, keys, way(tags, 'whose:has_none'))
    expect(own).toEqual({
      column: 'tags',
      op: 'has_none',
      value: null,
      where: { column: 'title', op: 'eq', value: '' },
    })
    // How many of them answer changes, and what is asked of them stays.
    const said = { ...own, where: { column: 'title', op: 'contains', value: 'sofa' } as Condition }
    expect(turned(tags, said, way(tags, 'whose:has_all'))).toEqual({ ...said, op: 'has_all' })
    // Another column of theirs is asked from the start.
    expect(asking(said, begin(tags.reach!.fields[1]!)).where).toEqual({
      column: 'position',
      op: 'eq',
      value: '',
    })
    // And back to the rows themselves, nothing of the other question is left.
    expect(turned(tags, said, way(tags, 'has_any'))).toEqual({
      column: 'tags',
      op: 'has_any',
      value: [],
    })
  })

  test('a value is kept where the new way reads it as the old one did', () => {
    const said: Condition = { column: 'name', op: 'eq', value: 'sofa' }
    expect(turned(name, said, way(name, 'contains')).value).toBe('sofa')
    expect(turned(name, said, way(name, 'is_null')).value).toBe('')
    expect(
      turned(unit, { column: 'unit', op: 'eq', value: 'days' }, way(unit, 'in')).value
    ).toEqual([])
    expect(
      turned(unit, { column: 'unit', op: 'in', value: ['days'] }, way(unit, 'not_in')).value
    ).toEqual(['days'])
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

describe('a relation followed from one table to the next', () => {
  // Tables point at each other in rings: a section at its parent, which is a section.
  const sections: Field[] = [{ name: 'name', label: 'Name', operators: ['eq', 'contains'] }]
  const parent: Field = {
    name: 'parent_id',
    label: 'Parent',
    operators: ['eq', 'neq', 'is_null', 'not_null'],
    reach: { target: { schema: 'newsroom', table: 'sections' }, many: false, fields: sections },
  }
  sections.push(parent)

  test('the columns of a ring are the same columns, however far round it is gone', () => {
    expect(parent.reach!.fields[1]!.reach!.fields[1]).toBe(parent)
  })

  test('a relation of the rows reached is followed in turn', () => {
    const one = turned(parent, begin(parent), way(parent, 'whose:has_any'))
    // The line under it asks of a column of theirs: their own parent, and what it holds.
    const two = asking(one, turned(parent, begin(parent), way(parent, 'whose:has_any')))
    expect(two).toEqual({
      column: 'parent_id',
      op: 'has_any',
      value: null,
      where: {
        column: 'parent_id',
        op: 'has_any',
        value: null,
        where: { column: 'name', op: 'eq', value: '' },
      },
    })
    // It is made when the last of them holds a value, and not before.
    expect(made(two)).toBe(false)
    const said = asking(two, asking(two.where!, { column: 'name', op: 'eq', value: 'News' }))
    expect(made(said)).toBe(true)
    expect(
      askedOf({ groups: [{ any: false, conditions: [two, said] }] }).groups[0]!.conditions
    ).toEqual([said])
  })

  test('a condition follows so many relations and no more: the last is asked of its rows', () => {
    expect(mayFollow(0)).toBe(true)
    expect(mayFollow(2)).toBe(true)
    expect(mayFollow(3)).toBe(false)
    expect(ways(parent, mayFollow(2)).some((one) => one.reached)).toBe(true)
    expect(ways(parent, mayFollow(3)).map((one) => one.value)).toEqual([
      'eq',
      'neq',
      'is_null',
      'not_null',
    ])
  })
})

describe('what a value is written with', () => {
  test('the input is of what is asked', () => {
    expect(listed('has_any')).toBe(true)
    expect(listed('in')).toBe(true)
    expect(listed('eq')).toBe(false)
    expect(editorOf(name, 'eq')).toBe('text')
    expect(editorOf(name, 'is_null')).toBeNull()
    expect(editorOf(visits, 'gt')).toBe('number')
    expect(editorOf({ ...visits, input: 'boolean' }, 'eq')).toBe('boolean')
    expect(editorOf({ ...visits, input: 'date' }, 'lte')).toBe('date')
    // The rows a relation reaches are picked, one or many.
    expect(editorOf(tags, 'has_any')).toBe('rows')
    expect(editorOf(section, 'neq')).toBe('rows')
    // A key whose rows the reader may not read is written as it is.
    expect(editorOf({ ...section, reach: undefined }, 'eq')).toBe('text')
    // A column held to a few values is chosen among them, one or several.
    expect(editorOf(unit, 'eq')).toBe('choice')
    expect(editorOf(unit, 'not_in')).toBe('choices')
    expect(editorOf({ ...name, operators: ['in'] }, 'in')).toBe('list')
    // A part of a value is words, whatever the column holds.
    expect(editorOf(unit, 'contains')).toBe('text')
    expect(editorOf(undefined, 'eq')).toBe('text')
  })
})

describe('the filter that is asked', () => {
  test('a condition asks nothing until it holds a value', () => {
    expect(made(begin(name))).toBe(false)
    expect(made({ column: 'name', op: 'eq', value: 'sofa' })).toBe(true)
    expect(made({ column: 'name', op: 'is_null', value: '' })).toBe(true)
    expect(made({ column: 'visits', op: 'eq', value: 0 })).toBe(true)
    expect(made({ column: 'active', op: 'eq', value: false })).toBe(true)
    expect(made(begin(tags))).toBe(false)
    expect(made({ column: 'tags', op: 'has_any', value: ['', 'x'] })).toBe(true)
    // A condition on the rows a relation reaches is made when what it asks of them is.
    const own = turned(tags, begin(tags), way(tags, 'whose:has_any'))
    expect(made(own)).toBe(false)
    expect(made({ ...own, where: { ...own.where!, value: 'sofa' } })).toBe(true)
  })

  test('what is still being made is left out, and a group of nothing with it', () => {
    const said: Condition = { column: 'name', op: 'eq', value: 'sofa' }
    expect(
      askedOf({
        groups: [
          { any: true, conditions: [said, begin(name)] },
          { any: false, conditions: [begin(tags)] },
        ],
      })
    ).toEqual({ groups: [{ any: true, conditions: [said] }] })
  })

  test('two filters that ask the same are the same, whatever order they were written in', () => {
    const one = { groups: [{ any: false, conditions: [{ column: 'a', op: 'eq', value: 1 }] }] }
    const other = { groups: [{ conditions: [{ value: 1, op: 'eq', column: 'a' }], any: false }] }
    expect(keyOf(one as never)).toBe(keyOf(other as never))
    expect(keyOf(one as never)).not.toBe(keyOf({ groups: [] }))
  })
})
