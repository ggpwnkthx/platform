/**
 * What a body says it touches, read from its text. The reading is a best effort and says so:
 * a name that resolves to nothing is not invented, a body that builds its statements at run
 * time is opaque, and a read is told from a write only where the words say which it is.
 */
import { describe, expect, test } from 'bun:test'
import { scan } from '../src/workflow/scan.ts'

const named = (body: string) => scan(body).references.map((one) => `${one.kind} ${one.name}`)

describe('a body read for what it touches', () => {
  test('says what it reads, writes and calls', () => {
    expect(named('SELECT * FROM campaigns.objectives JOIN campaigns.audit a ON true')).toEqual([
      'reads campaigns.objectives',
      'reads campaigns.audit',
    ])
    expect(
      named('INSERT INTO campaigns.audit(said) SELECT label FROM campaigns.objectives')
    ).toEqual(['writes campaigns.audit', 'reads campaigns.objectives'])
    expect(named('UPDATE campaigns.objectives SET label = $1 WHERE id = $2')).toEqual([
      'writes campaigns.objectives',
    ])
    expect(named('CALL campaigns.refresh(1)')).toEqual(['calls campaigns.refresh'])
  })

  test('takes a delete for the write it is', () => {
    expect(named('DELETE FROM campaigns.audit WHERE said = $1')).toEqual(['writes campaigns.audit'])
  })

  test('leaves out what the body itself makes, and what is not a name', () => {
    expect(
      named('WITH recent AS (SELECT * FROM campaigns.objectives) SELECT * FROM recent')
    ).toEqual(['reads campaigns.objectives'])
    expect(named('SELECT 1')).toEqual([])
  })

  test('reads a quoted name, and nothing of a comment or a string', () => {
    expect(named('SELECT * FROM "campaigns"."objectives" -- from campaigns.audit\n')).toEqual([
      'reads "campaigns"."objectives"',
    ])
    expect(named("SELECT 'campaigns.audit' AS said")).toEqual([])
  })

  test('says nothing of a body that builds its statements at run time', () => {
    const dynamic = scan("EXECUTE format('DELETE FROM %I', target)")
    expect(dynamic.opaque).toBe(true)
    expect(dynamic.references).toEqual([])
  })

  test('says one thing once, however often it is said', () => {
    expect(named('SELECT * FROM a JOIN a ON true')).toEqual(['reads a'])
  })
})
