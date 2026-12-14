import { beforeEach, describe, expect, test } from 'bun:test'
import { staging } from '../src/data/staging.ts'

/** A row as it was read: an id, the version the reader saw, and two columns. */
const row = (id: string, name: string, cpm: number, version = 3) => ({ id, name, cpm, version })
const rows = [row('a', 'First', 10), row('b', 'Second', 20)]
const name = (_key: string, held: Record<string, unknown> | null) =>
  held ? String(held.name) : 'New row'
const label = (column: string) => (column === 'cpm' ? 'CPM' : 'Name')

beforeEach(() => {
  staging.forget('s', 't')
  staging.forget('s', 'u')
})

describe('what is staged in a grid', () => {
  test('is an UPDATE of the row, guarded by the version the reader saw', () => {
    expect(staging.set('s', 't', 'a', rows[0]!, 'name', 'Changed')).toBe(true)
    const [statement] = staging.statements('s', 't')
    expect(statement!.sql).toBe('UPDATE "s"."t" SET "name" = $1 WHERE "id" = $2 AND "version" = $3')
    expect(statement!.parameters).toEqual(['Changed', 'a', 3])
    expect(statement!.changesARow).toBe(true)
  })

  test('is nothing where the cell is written with what it holds', () => {
    expect(staging.set('s', 't', 'a', rows[0]!, 'name', 'First')).toBe(false)
    expect(staging.of('s', 't').size).toBe(0)
    expect(staging.statements('s', 't')).toEqual([])
  })

  test('is said in words: the row, the column, what was there and what is', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'Changed')
    staging.set('s', 't', 'a', rows[0]!, 'cpm', 12.5)
    staging.set('s', 't', 'b', rows[1]!, 'cpm', null)
    expect(staging.said('s', 't', name, label)).toEqual([
      { key: 'a', column: 'name', line: 'First — Name: First → Changed' },
      { key: 'a', column: 'cpm', line: 'First — CPM: 10 → 12.5' },
      { key: 'b', column: 'cpm', line: 'Second — CPM: 20 → empty' },
    ])
  })

  test('is written as the column is: a JSON document as its text', () => {
    staging.set('s', 't', 'a', rows[0]!, 'data', { rule: 1 })
    const [statement] = staging.statements('s', 't', (_, value) => JSON.stringify(value))
    expect(statement!.parameters).toEqual(['{"rule":1}', 'a', 3])
  })

  test('is kept for each table, and another table forgets nothing of it', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'Changed')
    staging.set('s', 'u', 'b', rows[1]!, 'name', 'Other')
    expect(staging.tables()).toEqual(['s.t', 's.u'])
    staging.forget('s', 'u')
    expect(staging.of('s', 't').size).toBe(1)
    expect(staging.tables()).toEqual(['s.t'])
  })
})

describe('a row to be made', () => {
  test('is an INSERT of what was written in it, and an empty one writes nothing', () => {
    const key = staging.add('s', 't')
    expect(staging.statements('s', 't')).toEqual([])
    staging.set('s', 't', key, null, 'name', 'Made')
    const [statement] = staging.statements('s', 't')
    expect(statement!.sql).toBe('INSERT INTO "s"."t" ("name") VALUES ($1)')
    expect(statement!.parameters).toEqual(['Made'])
    expect(staging.said('s', 't', name, label)).toEqual([
      { key, column: 'name', line: 'New row — Name: empty → Made' },
    ])
  })

  test('is forgotten on its own, and takes its changes with it', () => {
    const key = staging.add('s', 't')
    staging.set('s', 't', key, null, 'name', 'Made')
    staging.set('s', 't', 'a', rows[0]!, 'name', 'Changed')
    staging.forget('s', 't', key)
    expect([...staging.of('s', 't').keys()]).toEqual(['a'])
    // What was done to the row that is gone is not taken back, or made again.
    expect(staging.undo('s', 't')).toBe(true)
    expect(staging.of('s', 't').size).toBe(0)
    expect(staging.redo('s', 't')).toBe(true)
    expect(staging.of('s', 't').size).toBe(1)
  })
})

describe('a change', () => {
  test('is taken back and made again, one at a time', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'One')
    staging.set('s', 't', 'a', rows[0]!, 'name', 'Two')
    staging.set('s', 't', 'a', rows[0]!, 'cpm', 99)
    expect(staging.undo('s', 't')).toBe(true)
    expect(staging.of('s', 't').get('a')!.values).toEqual({ name: 'Two' })
    expect(staging.undo('s', 't')).toBe(true)
    expect(staging.of('s', 't').get('a')!.values).toEqual({ name: 'One' })
    expect(staging.undo('s', 't')).toBe(true)
    expect(staging.of('s', 't').size).toBe(0)
    expect(staging.undo('s', 't')).toBe(false)
    expect(staging.redo('s', 't')).toBe(true)
    expect(staging.of('s', 't').get('a')!.values).toEqual({ name: 'One' })
  })

  test('is no change once the cell holds what the row was read with', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'One')
    staging.set('s', 't', 'a', rows[0]!, 'name', 'First')
    expect(staging.of('s', 't').size).toBe(0)
    // The row as it was read is still known, so the change before is taken back to it.
    expect(staging.undo('s', 't')).toBe(true)
    expect(staging.of('s', 't').get('a')!.values).toEqual({ name: 'One' })
  })

  test('a new change leaves what was taken back behind', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'One')
    staging.undo('s', 't')
    staging.set('s', 't', 'a', rows[0]!, 'name', 'Two')
    expect(staging.redo('s', 't')).toBe(false)
    expect(staging.of('s', 't').get('a')!.values).toEqual({ name: 'Two' })
  })

  test('a row whose write was refused is marked, until it is changed again', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'One')
    staging.set('s', 't', 'b', rows[1]!, 'name', 'Two')
    // An empty row to be made is no statement: the keys are those a statement is made for.
    staging.add('s', 't')
    expect(staging.keys('s', 't')).toEqual(['a', 'b'])
    staging.refuse('s', 't', staging.keys('s', 't')[1]!, 'a value the column may not hold')
    expect(staging.of('s', 't').get('b')!.refused).toBe('a value the column may not hold')
    expect(staging.of('s', 't').get('a')!.refused).toBeUndefined()
    staging.set('s', 't', 'b', rows[1]!, 'name', 'Three')
    expect(staging.of('s', 't').get('b')!.refused).toBeUndefined()
  })

  test('a cell is put back on its own', () => {
    staging.set('s', 't', 'a', rows[0]!, 'name', 'One')
    staging.set('s', 't', 'a', rows[0]!, 'cpm', 99)
    staging.revert('s', 't', 'a', 'name')
    expect(staging.of('s', 't').get('a')!.values).toEqual({ cpm: 99 })
    // A cell that was not changed has nothing to put back.
    staging.revert('s', 't', 'a', 'id')
    expect(staging.of('s', 't').get('a')!.values).toEqual({ cpm: 99 })
  })
})
