import { type Db, type Where, dropOf, renameOf } from '@platform/core'
import type { Kind } from './kinds.ts'

/**
 * The things a schema holds beside its tables: the views it reads through, the routines it
 * calls, the sequences it counts with, and the triggers that fire on its rows. Each is read
 * from the catalog, as PostgreSQL holds it, and each change is the kinds table's own.
 */

/** A view of a schema. */
export interface ViewRow {
  name: string
  kind: string
  definition: string
}

export const views: Kind<ViewRow> = {
  name: 'views',
  noun: 'view',
  title: 'Views',
  note: 'The views this schema holds. Each is read the same way.',
  empty: 'This schema holds no view that you may see.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.views
      .filter((one) => one.schema === where.schema)
      .map((one) => ({ name: one.name, kind: one.kind, definition: one.definition }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'View' },
    { source: 'kind', label: 'Kind' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [renameOf({ kind: 'view', schema: where.schema, name: row.name }, name)]
  },
  remove: (row, where) => [
    dropOf({ kind: 'view', schema: where.schema, name: row.name }, { ifExists: true }),
  ],
}

/** A routine of a schema: a function or a procedure, and the arguments that name it. */
export interface RoutineRow {
  name: string
  signature: string
  kind: string
  language: string
  returns: string | null
}

export const routines: Kind<RoutineRow> = {
  name: 'routines',
  noun: 'routine',
  title: 'Routines',
  note: 'The functions and procedures this schema holds. Each is read the same way.',
  empty: 'This schema holds no routine that you may see.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.routines
      .filter((one) => one.schema === where.schema)
      .map((one) => ({
        name: one.name,
        signature: one.signature,
        kind: one.kind ?? 'function',
        language: one.language,
        returns: one.returns,
      }))
  },
  key: (row) => row.signature,
  columns: [
    { source: 'name', label: 'Routine' },
    { source: 'kind', label: 'Kind' },
    { source: 'language', label: 'Language' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [
      renameOf(
        {
          kind: row.kind === 'procedure' ? 'procedure' : 'function',
          schema: where.schema,
          name: row.signature,
        },
        name
      ),
    ]
  },
  remove: (row, where) => [
    dropOf(
      {
        kind: row.kind === 'procedure' ? 'procedure' : 'function',
        schema: where.schema,
        name: row.signature,
      },
      { ifExists: true }
    ),
  ],
}

/** A sequence of a schema: what it counts, and by how much. */
export interface SequenceRow {
  name: string
  type: string
  increment: string
  owner: string
}

export const sequences: Kind<SequenceRow> = {
  name: 'sequences',
  noun: 'sequence',
  title: 'Sequences',
  note: 'The sequences this schema holds. Each is read the same way.',
  empty: 'This schema holds no sequence that you may see.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.sequences
      .filter((one) => one.schema === where.schema)
      .map((one) => ({
        name: one.name,
        type: one.type,
        increment: one.increment,
        owner: one.owner,
      }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Sequence' },
    { source: 'type', label: 'Type' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [renameOf({ kind: 'sequence', schema: where.schema, name: row.name }, name)]
  },
  remove: (row, where) => [
    dropOf({ kind: 'sequence', schema: where.schema, name: row.name }, { ifExists: true }),
  ],
}

/** A trigger of a table: the function it calls, and whether it fires. */
export interface TriggerRow {
  name: string
  table: string
  function: string
  enabled: boolean
}

export const triggers: Kind<TriggerRow> = {
  name: 'triggers',
  noun: 'trigger',
  title: 'Triggers',
  note: 'The triggers of the tables of this schema. Each is read the same way.',
  empty: 'This schema holds no trigger that you may see.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.triggers
      .filter((one) => one.schema === where.schema)
      .map((one) => ({
        name: one.name,
        table: one.table,
        function: one.function,
        enabled: one.enabled,
      }))
  },
  key: (row) => `${row.table}.${row.name}`,
  columns: [
    { source: 'name', label: 'Trigger' },
    { source: 'table', label: 'Table' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [
      renameOf({ kind: 'trigger', schema: where.schema, table: row.table, name: row.name }, name),
    ]
  },
  remove: (row, where) => [
    dropOf(
      { kind: 'trigger', schema: where.schema, table: row.table, name: row.name },
      { ifExists: true }
    ),
  ],
}
