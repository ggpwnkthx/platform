import { describe, expect, test } from 'bun:test'
import { cellAt, columnsAt } from '../src/ui/dashboard/arrange.tsx'

/**
 * What the board a dashboard is arranged on measures: which of its cells a point of the
 * page is in, and how many of its twelve columns a point is over.
 */

const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
})

describe('which cell a point of the page is in', () => {
  const cells = [box(0, 0, 100, 50), box(116, 0, 216, 50), box(0, 66, 100, 116)]

  test('is the cell that holds it', () => {
    expect(cellAt(cells, 50, 25)).toBe(0)
    expect(cellAt(cells, 200, 10)).toBe(1)
    expect(cellAt(cells, 100, 100)).toBe(2)
    // The edges of a cell are its own.
    expect(cellAt(cells, 0, 0)).toBe(0)
    expect(cellAt(cells, 216, 50)).toBe(1)
  })

  test('is nothing, where the point is between the cells or off the board', () => {
    expect(cellAt(cells, 108, 25)).toBeNull()
    expect(cellAt(cells, 50, 58)).toBeNull()
    expect(cellAt(cells, 300, 25)).toBeNull()
    expect(cellAt([], 50, 25)).toBeNull()
  })
})

describe('how many of the twelve columns a point is over', () => {
  // Twelve columns of 84 with a gap of 16 between them: a pitch of 100, and a board 1168 wide.
  const board = { left: 100, width: 1168 }

  test('is the column the point falls in', () => {
    expect(columnsAt(board, 16, 100)).toBe(1)
    expect(columnsAt(board, 16, 190)).toBe(1)
    expect(columnsAt(board, 16, 200)).toBe(2)
    expect(columnsAt(board, 16, 684)).toBe(6)
    expect(columnsAt(board, 16, 1267)).toBe(12)
  })

  test('gives half of a gap to the column on the left of it', () => {
    // The gap runs from 184 to 200: its first half is the first column, its second the second.
    expect(columnsAt(board, 16, 186)).toBe(1)
    expect(columnsAt(board, 16, 194)).toBe(2)
  })

  test('is never fewer than one, nor more than twelve', () => {
    expect(columnsAt(board, 16, -500)).toBe(1)
    expect(columnsAt(board, 16, 5000)).toBe(12)
  })

  test('is one, where the board has no width to measure', () => {
    expect(columnsAt({ left: 0, width: 0 }, 0, 300)).toBe(1)
    expect(columnsAt({ left: 0, width: Number.NaN }, 16, 300)).toBe(1)
  })
})
