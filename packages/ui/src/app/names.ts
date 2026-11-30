import {
  type Catalog,
  humanized,
  isJoinTable,
  labelColumn,
  type PresentationIndex,
  presentationOf,
} from '@platform/core'
import type { Signed } from '../session/session.ts'

/** What a schema, a table or a column is called: what its owner said, or its own name. */
export const nameOf = (
  presentations: PresentationIndex,
  schema: string,
  table?: string,
  column?: string
) =>
  presentationOf(presentations, schema, table, column).displayName ??
  humanized(column ?? table ?? schema)

/** The tables a schema's rows are kept in, before its join tables and its views. */
export const tablesFirst = (catalog: Catalog, schema: string) => {
  const all = catalog.tables.filter((t) => t.schema === schema)
  const aside = (t: (typeof all)[number]) => t.kind !== 'r' || isJoinTable(catalog, schema, t.name)
  return { main: all.filter((t) => !aside(t)), aside: all.filter(aside) }
}

/** The column a row of a table is known by. */
export const labelOf = (signed: Signed, schema: string, table: string) =>
  labelColumn(
    signed.catalog,
    schema,
    table,
    presentationOf(signed.presentations, schema, table).displayColumn
  )

/** The schemas a reader may look into, their own first. */
export const schemasOf = (catalog: Catalog) =>
  catalog.schemas.filter(
    (s) => s.kind === 'user' || catalog.tables.some((t) => t.schema === s.name && t.can_select)
  )
