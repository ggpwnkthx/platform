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

/** Whether a relation is a view, plain or materialized, rather than a table. */
export const isView = (t: { kind: string }) => t.kind === 'v' || t.kind === 'm'

/** The tables a schema's rows are kept in, apart from its join tables; its views are elsewhere. */
export const tablesOf = (catalog: Catalog, schema: string) => {
  const all = catalog.tables.filter((t) => t.schema === schema && !isView(t))
  const join = (t: (typeof all)[number]) => isJoinTable(catalog, schema, t.name)
  return { main: all.filter((t) => !join(t)), joins: all.filter(join) }
}

/** A schema's views. */
export const viewsOf = (catalog: Catalog, schema: string) =>
  catalog.tables.filter((t) => t.schema === schema && isView(t))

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
