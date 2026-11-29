/**
 * A group of rows: the value of the grouped column, and how many rows hold it. The count
 * is of the whole group, as PostgreSQL counted it, and never of a page of it.
 */
export interface Group {
  key: string
  count: number
}

/** A row of the grid: a row of the table, or the head of a group of them. */
export type Slot<Row> = { row: Row; at: number } | { group: Group; at: number }
