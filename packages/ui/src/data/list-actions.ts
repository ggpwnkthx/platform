import type { ColumnInfo, RelationPath } from '@platform/core'
import { cellMenu } from './cell-menu.ts'
import type { useStaged } from './staged.ts'
import { parse } from './staging.ts'

/**
 * The list's own actions: what a cell may do, and what the reader asks of it. A cell of
 * a row that is there is changed; a cell of a row that is being made is written as an
 * INSERT; and a link is chosen in another table.
 */
export function useListActions(props: {
  /** The rows as they were read. */
  rows: Record<string, unknown>[]
  /** The columns of the table, as the reader may write them. */
  columns: ColumnInfo[]
  /** The links of the table: where a link is written. */
  linkPaths: Record<string, RelationPath>
  /** The changes that are staged, and the statements that would write them. */
  staged: ReturnType<typeof useStaged>
}) {
  /** A cell is edited: a link is chosen, or a value is changed. */
  const change = (row: Record<string, unknown>, column: string, typed: unknown) => {
    // A row that is being made is written as an INSERT, and not as a change of a row.
    const key = (row as { __made?: string }).__made
    if (key) {
      const info = props.columns.find((one) => one.name === column)
      props.staged.insert(key, column, info ? parse(info, typed) : typed)
      return
    }
    if (props.linkPaths[column]) {
      props.staged.link(String(row.id ?? ''), column, (typed as string[]) ?? [])
      return
    }
    props.staged.edit(props.rows, props.columns, row, column, typed)
  }
  /** A range of cells is pasted: each is a change, staged as any other edit. */
  const paste = (cells: { row: Record<string, unknown>; column: string; text: string }[]) =>
    props.staged.paste(props.columns, cells)
  /** A cell's own menu: what may be done to the value it holds. */
  const menu = (row: Record<string, unknown>, column: string) =>
    cellMenu({
      row,
      column,
      columns: props.columns,
      staged: props.staged.staged.get(String(row.id ?? ''))?.values,
      clear: () => change(row, column, null),
      undo: () => props.staged.undo(String(row.id ?? ''), column),
    })
  return { change, paste, menu }
}
