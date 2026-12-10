/**
 * What a long read costs the page, and what the reader is told of it: the rows a list holds
 * are the reader's own number, within bounds, and an export that ends before its rows do
 * says what ended it, how far it had come, and that the file was not written.
 */
import { describe, expect, test } from 'bun:test'
import { TooMany } from '@platform/core'
import { ended } from '../src/data/export.tsx'
import { HELD, rowsHeld } from '../src/session/settings.ts'

describe('the rows a list holds', () => {
  test('are the usual number until the reader says another', () => {
    expect(rowsHeld(undefined)).toBe(HELD.usual)
    expect(rowsHeld('many')).toBe(HELD.usual)
    expect(rowsHeld(Number.NaN)).toBe(HELD.usual)
  })

  test('are the reader’s own number, held within the bounds', () => {
    expect(rowsHeld(20_000)).toBe(20_000)
    expect(rowsHeld(1)).toBe(HELD.fewest)
    expect(rowsHeld(10 ** 12)).toBe(HELD.most)
    expect(rowsHeld(250.6)).toBe(251)
  })
})

describe('an export that ends before its rows do', () => {
  const failed = (code: string, message: string) => Object.assign(new Error(message), { code })

  test('says how far it had come, and that nothing was written', () => {
    for (const error of [
      new Error('whatever'),
      failed('57014', 'canceling statement due to statement timeout'),
    ])
      expect(ended(error, 12_000)).toContain(
        '12,000 rows had been read, and nothing was written to the file.'
      )
  })

  test('names the statement’s time when a batch ran out of it', () => {
    const said = ended(failed('57014', 'canceling statement due to statement timeout'), 0)
    expect(said).toContain('longer than this site lets a statement run')
    expect(said).toContain('index')
  })

  test('names the session’s lifetime when the session ended', () => {
    const said = ended(new Error('Connection terminated unexpectedly'), 5)
    expect(said).toContain('The session ended before the read did')
    expect(said).toContain('lifetime')
  })

  test('names the transaction’s wait, the page’s bound, and the disk', () => {
    expect(
      ended(failed('25P03', 'terminating connection due to idle-in-transaction timeout'), 1)
    ).toContain('waited between two batches')
    expect(ended(new TooMany({ rows: 100_000, bytes: 64 * 1024 * 1024 }, 'bytes'), 1)).toContain(
      '64 MB'
    )
    expect(ended(new DOMException('full', 'QuotaExceededError'), 1)).toContain('no room left')
  })

  test('says PostgreSQL’s own refusal as it is, where it is none of those', () => {
    expect(ended(failed('42501', 'permission denied for table stories'), 0)).toContain(
      'permission denied for table stories (42501)'
    )
  })
})
