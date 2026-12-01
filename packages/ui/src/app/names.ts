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

/**
 * A view written to take rows as a table does: an enabled trigger does its inserts, INSTEAD
 * OF the insert PostgreSQL would refuse. It is listed, and written, with the tables.
 */
export const takesRows = (catalog: Catalog, t: { schema: string; name: string; kind: string }) =>
  t.kind === 'v' &&
  catalog.triggers.some(
    (g) =>
      g.schema === t.schema &&
      g.table === t.name &&
      g.enabled &&
      /\bINSTEAD OF (?:\w+ OR )*INSERT\b/.test(g.definition)
  )

/** Whether a relation is listed with the views: a view, unless it takes rows as a table does. */
export const listedAsView = (catalog: Catalog, t: { schema: string; name: string; kind: string }) =>
  isView(t) && !takesRows(catalog, t)

/** The tables a schema's rows are kept in, apart from its join tables; its views are elsewhere. */
export const tablesOf = (catalog: Catalog, schema: string) => {
  const all = catalog.tables.filter((t) => t.schema === schema && !listedAsView(catalog, t))
  const join = (t: (typeof all)[number]) => isJoinTable(catalog, schema, t.name)
  return { main: all.filter((t) => !join(t)), joins: all.filter(join) }
}

/** A schema's views, apart from those that take rows as a table does. */
export const viewsOf = (catalog: Catalog, schema: string) =>
  catalog.tables.filter((t) => t.schema === schema && listedAsView(catalog, t))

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
