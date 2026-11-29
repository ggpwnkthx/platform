import {
  type Catalog,
  type Db,
  type Identity,
  type Where,
  dropOf,
  dropTableStatement,
  renameOf,
} from '@platform/core'
import type { resolveColumns } from '../columns/resolve.ts'
import type { Field } from './fields.ts'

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
  /** The fields the form asks for, as data. */
  fields: Field[]
  /**
   * Whether the change is offered. It is PostgreSQL's own answer, read from the catalog —
   * who owns the thing — and never a rule of the interface's: PostgreSQL still judges the
   * statement.
   */
  may?(where: Where, ctx: Ctx): boolean
  /** What the form starts with. */
  defaults?(where: Where, row?: Row): Record<string, unknown>
  /** The statements a change is. Throwing says why there are none yet. */
  create?(form: Record<string, unknown>, where: Where): string[]
  update?(form: Record<string, unknown>, where: Where, row: Row): string[]
  remove?(row: Row, where: Where): string[]
}

/** The tables of a schema. */
export interface TableRow {
  name: string
  kind: string
  owner: string
  rls: boolean
  comment: string | null
  system: boolean
  can_alter: boolean
  can_grant: boolean
}

export const tables: Kind<TableRow> = {
  name: 'tables',
  noun: 'table',
  title: 'Tables',
  note: 'The tables this schema holds. Each is read the same way: the rows of a table, and a row of its own.',
  empty: 'This schema holds no table that you may see.',
  async read(_db, where, ctx) {
    return ctx.catalog.tables
      .filter((table) => table.schema === where.schema)
      .map((table) => ({
        name: table.name,
        kind: table.kind,
        owner: table.owner,
        rls: table.rls,
        comment: table.comment,
        system: table.system,
        can_alter: table.can_alter,
        can_grant: table.can_grant,
      }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Table' },
    { source: 'kind', label: 'Kind' },
    { source: 'owner', label: 'Owner' },
  ],
  fields: [],
  remove: (row, where) => [dropTableStatement(where.schema, row.name)],
}

/** A type of the schema: what it is, and the name PostgreSQL calls it by. */
export interface TypeRow {
  name: string
  kind: string
  label: string
}

export const types: Kind<TypeRow> = {
  name: 'types',
  noun: 'type',
  title: 'Types',
  note: 'The types this schema holds. Each is read the same way: the rows of a type, and a row of its own.',
  empty: 'This schema holds no type that you may see.',
  async read(_db, where, ctx) {
    return ctx.catalog.types
      .filter((type) => type.schema === where.schema)
      .map((type) => ({ name: type.bare, kind: type.kind, label: type.label }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Type' },
    { source: 'kind', label: 'Kind' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [renameOf({ kind: 'type', schema: where.schema, name: row.name }, name)]
  },
  remove: (row, where) => [
    dropOf({ kind: 'type', schema: where.schema, name: row.name }, { ifExists: true }),
  ],
}
