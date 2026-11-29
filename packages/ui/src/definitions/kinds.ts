import { type Catalog, type Db, type Identity, type Where } from '@platform/core'
import type { resolveColumns } from '../columns/resolve.ts'
import type { Field } from './fields.tsx'

/**
 * The kinds of thing PostgreSQL holds beside rows. Every kind is the same answers — what
 * its rows are, what its form asks, and the statements a change is — so every page that
 * lists one is the same surface, and every change goes through the same one.
 */
export interface Ctx {
  catalog: Catalog
  presentations: Parameters<typeof resolveColumns>[4]
  /** Who the reader is, and what PostgreSQL says they may do. */
  identity: Identity
  /** Where the kind is being read: the schema, and the table it is of. */
  where: Where
  /** Whether the form is changing a row that is there, or making one that is not. */
  changing: boolean
}

export interface Kind<Row = Record<string, unknown>> {
  /** The name its rows are asked for by. */
  name: string
  /** One of them, in words: "column", "row policy". */
  noun: string
  /** The heading its table stands under, and the note beneath it. */
  title: string
  note: string
  /** What is said where there are none. */
  empty: string
  /** The rows of the kind, as PostgreSQL answers for the reader. */
  read(db: Db, where: Where, ctx: Ctx): Promise<Row[]>
  /** What tells one row from another. */
  key(row: Row): string
  /**
   * The columns the table of them shows. A column may carry a mark: what is held, said as
   * the whole of it, some of it, or none of it.
   */
  columns: { source: string; label: string; mark?: (row: Row) => 'all' | 'some' | 'none' }[]
  /** The fields the form asks for, as data. A field that needs the catalog is asked of it. */
  fields: Field[] | ((ctx: Ctx) => Field[])
  /**
   * Whether the change is offered for this row: PostgreSQL's own answer, read from the
   * catalog — who owns the thing — and never a rule of the interface's.
   */
  mayRow?(row: Row, where: Where, ctx: Ctx): boolean
  /**
   * Where a row of this kind leads, where a row is a place and not a change: the tables of
   * a schema lead to the table's own definition.
   */
  to?(row: Row, where: Where): string | null
  /**
   * Whether the change is offered. It is PostgreSQL's own answer, read from the catalog —
   * who owns the thing — and never a rule of the interface's: PostgreSQL still judges the
   * statement.
   */
  may?(where: Where, ctx: Ctx): boolean
  /** What the form starts with. */
  defaults?(where: Where, row?: Row): Record<string, unknown>
  /** The statements a change is. Throwing says why there are none yet. */
  create?(form: Record<string, unknown>, where: Where, ctx: Ctx): string[]
  update?(form: Record<string, unknown>, where: Where, row: Row, ctx: Ctx): string[]
  remove?(row: Row, where: Where, ctx: Ctx): string[]
}
