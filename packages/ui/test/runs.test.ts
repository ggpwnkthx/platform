import { describe, expect, test } from 'bun:test'
import { took } from '../src/workflow/runs.ts'

/**
 * How long a job's run took, in the words a step's details say it in. None of this opens a
 * database: the moments are the scheduler's own, and the length is read from them.
 */

describe('how long a run took', () => {
  const run = (start: string, end: string | null) => ({ start_time: start, end_time: end })

  test('a length is said in the largest unit that reads', () => {
    expect(took(run('2026-01-01 03:17:00.000+00', '2026-01-01 03:17:00.350+00'))).toBe('350 ms')
    expect(took(run('2026-01-01 03:17:00+00', '2026-01-01 03:17:01.200+00'))).toBe('1.2 s')
    expect(took(run('2026-01-01 03:17:00+00', '2026-01-01 03:19:05+00'))).toBe('2 min 5 s')
    expect(took(run('2026-01-01 03:17:00+00', '2026-01-01 04:20:00+00'))).toBe('1 h 3 min')
  })

  test('a run that has not ended, or whose moments cannot be read, says so', () => {
    expect(took(run('2026-01-01 03:17:00+00', null))).toBe('not ended')
    expect(took(run('whenever', 'later'))).toBe('unknown')
    // An end before its start is a clock, not a length.
    expect(took(run('2026-01-01 03:17:05+00', '2026-01-01 03:17:00+00'))).toBe('unknown')
  })
})
