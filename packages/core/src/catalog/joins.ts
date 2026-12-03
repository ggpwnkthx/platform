import { systemColumns } from '../sql/column.ts'
import type { ColumnInfo, IndexInfo, JoinInfo, RelationInfo } from './types.ts'

/**
 * The join tables among the relations: a table made of two foreign keys and nothing else,
 * with a unique index over both columns, is a link between two rows and not a copy of one.
 *
 * A link may carry payload: columns of its own, beside the two keys, holding what the link
 * is worth or when it began. The keys are what the pair is, and the unique index over them
 * is what makes the pair one link. A payload column is written by the database and not by
 * the link, so it must be nullable or hold a default of its own — otherwise a link written
 * without it would be refused, and the table is not a link this platform may write.
 */
export function joinTables(
  relations: RelationInfo[],
  indexes: IndexInfo[],
  columns: ColumnInfo[]
): JoinInfo[] {
  const tables: Record<string, RelationInfo[]> = {}
  for (const relation of relations) {
    const key = `${relation.schema}.${relation.table}`
    tables[key] = [...(tables[key] ?? []), relation]
  }
  return Object.values(tables).flatMap((held) => {
    if (held.length !== 2) return []
    const [left, right] = held as [RelationInfo, RelationInfo]
    const { schema, table } = left
    const here = (one: { schema: string; table: string }) =>
      one.schema === schema && one.table === table
    // A join table is made of the two keys and the columns every table is made with.
    const own = columns.filter((column) => here(column) && !systemColumns.includes(column.name))
    // The two keys are columns of the table: a table whose keys are not its own is not one.
    const pair = [left.column, right.column]
    if (!pair.every((key) => own.some((column) => column.name === key))) return []
    // The payload: the columns of the link that are not its keys.
    const payload = own.filter((column) => !pair.includes(column.name))
    if (payload.some((column) => column.required && !column.default)) return []
    const uniquePair = indexes.some(
      (index) =>
        index.unique &&
        here(index) &&
        index.columns.length === 2 &&
        index.columns.every((column) => pair.includes(column))
    )
    return uniquePair
      ? [{ schema, table, left, right, payload: payload.map((column) => column.name) }]
      : []
  })
}
