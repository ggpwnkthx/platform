/**
 * A group of rows: the value of the grouped column, and how many rows hold it. The count
 * is of the whole group, as PostgreSQL counted it, and never of a page of it.
 */
export interface Group {
  key: string
  count: number
}

/**
 * A row of the grid: a row of the table, the head of a group of them, or the line of a
 * row that is being made. The line of a new row is not a row yet: it is the place the
 * reader makes one.
 */
export type Slot<Row> =
  | { row: Row; at: number; fresh?: boolean }
  | { group: Group; at: number }
  | { new: true; at: number }
