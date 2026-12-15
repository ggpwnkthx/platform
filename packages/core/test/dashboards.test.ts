/**
 * The statements a dashboard is saved, changed and taken away with, and the reads that list
 * them: what each holds, and that a list is read without what the dashboards hold.
 */
import { describe, expect, test } from 'bun:test'
import type { Db, Result } from '../src/db.ts'
import {
  dashboardOf,
  dashboardRemoveStatement,
  dashboardsOf,
  dashboardStatement,
  dashboardUpdateStatement,
} from '../src/sql/dashboards.ts'

/** A database that answers nothing, and keeps the statements it was given. */
function recorder(): Db & { said: string[]; given: unknown[][] } {
  const said: string[] = []
  const given: unknown[][] = []
  const answer = async (text: string, params: unknown[] = []): Promise<Result> => {
    said.push(text)
    given.push(params)
    return { rows: [], fields: [], command: 'SELECT', rowCount: 0 }
  }
  return { said, given, query: answer } as unknown as Db & { said: string[]; given: unknown[][] }
}

describe('the statements a dashboard is written with', () => {
  test('a dashboard is saved with its name, its notes, whom it is shared with and its widgets', () => {
    const { sql, parameters } = dashboardStatement({
      name: 'Northwind',
      notes: 'What the objectives come to.',
      shared_with: 'viewers',
      definition: { widgets: [{ id: 'e4d1' }] },
    })
    expect(sql).toContain('INSERT INTO platform.dashboards')
    expect(sql).toContain('RETURNING id')
    expect(parameters).toEqual([
      'Northwind',
      'What the objectives come to.',
      'viewers',
      '{"widgets":[{"id":"e4d1"}]}',
    ])
  })

  test('what is left out is nothing: no notes, nobody, and no widgets yet', () => {
    const { parameters } = dashboardStatement({ name: 'Blank' })
    expect(parameters).toEqual(['Blank', null, null, '{"widgets":[]}'])
  })

  test('a change is made under the version the reader saw, and so is a removal', () => {
    const change = dashboardUpdateStatement('6f1c', 3, { name: 'Renamed' })
    expect(change.sql).toContain('UPDATE platform.dashboards')
    expect(change.sql).toContain('WHERE id = $5 AND version = $6')
    expect(change.parameters).toEqual(['Renamed', null, null, '{"widgets":[]}', '6f1c', 3])
    const remove = dashboardRemoveStatement('6f1c', 3)
    expect(remove.sql).toBe('DELETE FROM platform.dashboards WHERE id = $1 AND version = $2')
    expect(remove.parameters).toEqual(['6f1c', 3])
  })
})

describe('the reads of the dashboards', () => {
  test('a list is read without what the dashboards hold', async () => {
    const db = recorder()
    expect(await dashboardsOf(db)).toEqual([])
    expect(db.said[0]).toContain('FROM platform.dashboards ORDER BY name')
    expect(db.said[0]).not.toContain('definition')
  })

  test('one dashboard is read with its widgets, by its id', async () => {
    const db = recorder()
    expect(await dashboardOf(db, '6f1c')).toBeNull()
    expect(db.said[0]).toContain('definition')
    expect(db.said[0]).toContain('WHERE id = $1')
    expect(db.given[0]).toEqual(['6f1c'])
  })
})
