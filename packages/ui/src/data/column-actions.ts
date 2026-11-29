import type { ColumnActions } from '../columns/grid.ts'
import type { Column } from '../columns/types.ts'
import { session } from '../session/session.ts'

/**
 * What may be done to a column from its own menu: the rows are filtered by it, it is
 * changed in the model, or it is taken away. And where the links of a row are written:
 * the join table is the reader's to write, and only then.
 */
export function useColumnActions(props: {
  schema: string
  table: string
  columns: Column[]
  /** The rows are filtered by the column. */
  onFilter(name: string): void
  /** The column is changed, in the model. */
  onAlter(name: string): void
  /** The column is taken away: the statement is shown first. */
  onDrop(name: string): void
}) {
  const catalog = session.get()?.catalog
  /** The links of the table: where a link is written. */
  const linkPaths = Object.fromEntries(
    props.columns
      .filter((one) => one.link?.kind === 'links')
      .map((one) => [one.name, one.link!.path])
  )
  // Only the owner of the table may change it.
  const mayAlter =
    catalog?.tables.find((one) => one.schema === props.schema && one.name === props.table)
      ?.can_alter ?? false
  const actions: ColumnActions = {
    onFilter: props.onFilter,
    onAlter: props.onAlter,
    onDrop: mayAlter ? props.onDrop : undefined,
    mayLink: (column) => {
      const path = column.link?.path
      if (!path) return false
      return (
        catalog?.tables.find((one) => one.schema === path.schema && one.name === path.table)
          ?.can_insert ?? false
      )
    },
  }
  return { actions, linkPaths }
}
