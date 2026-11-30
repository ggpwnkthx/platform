/**
 * What a grid may be given beside its rows: the range of its cells, the menu of a cell,
 * and the line of a new row.
 */
export interface GridTools<Row> {
  /**
   * A range of cells may be chosen: a rectangle, copied as TSV, and pasted as a change
   * that is staged. The grid has none of it, and the kit draws it.
   */
  range?: {
    /** The pasted values: a change to a cell, staged as any other edit. */
    write(cells: { row: Row; column: string; text: string }[]): void
  }
  /**
   * A cell's own menu: what may be done to the value it holds. The cell opens it, with
   * the browser's own context menu or with the key that opens a menu everywhere else.
   */
  menu?(row: Row, column: string): { said: string; onClick?(): void; disabled?: boolean }[]
  /**
   * A new row may be made in the grid: it is a line at the end of it, and the values
   * written in it are staged as an INSERT.
   */
  onNew?(): void
  /** The row that is being made: it is the last line of the grid, and it is not a row yet. */
  fresh?: Row | null
  /** Another window of rows is read when the reader scrolls towards the end of them. */
  onMore?(): void
}

/**
 * The grid's scroll: another window of rows is read when the reader nears the end of
 * what is read.
 */
export const readMore = (event: { currentTarget: HTMLElement }, more?: () => void) => {
  const el = event.currentTarget
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) more?.()
}
