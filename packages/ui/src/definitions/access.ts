import {
  type Db,
  type GrantChange,
  type GrantInfo,
  grantChangeStatements,
  grantStatement,
} from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/**
 * What is held, and on what. A privilege is one of PostgreSQL's own names, and it is held
 * on the whole of a table or on some of its columns; a grant that PostgreSQL only warns of
 * changed nothing, and is a refusal.
 */
export interface GrantRow {
  grantee: string
  privilege: string
  /** The columns it is held on: none means the whole of the table. */
  columns: string[]
  grantable: boolean
}

/** The grants of every kind, as the ACLs hold them. */
export async function readGrants(db: Db, schema: string, table: string): Promise<GrantInfo[]> {
  const found = await db.query<GrantInfo>(
    `SELECT * FROM platform.access_grants WHERE schema = $1 AND "table" = $2`,
    [schema, table]
  )
  return found.rows
}

/** The marks of a privilege: the whole of it, some of it, or none of it. */
export const holdOf = (row: GrantRow): 'all' | 'some' | 'none' => {
  if (!row.columns.length) return 'all'
  return row.columns.length ? 'some' : 'none'
}

/** The columns a chooser holds, several at a time, joined by commas. */
const columnsOf = (value: unknown) =>
  String(value ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)

export const grants: Kind<GrantRow> = {
  name: 'grants',
  noun: 'privilege',
  title: 'Privileges',
  note: 'What each role holds on this table. A privilege held on some of its columns is held on half of it.',
  empty: 'No role holds anything on this table that you may see.',
  async read(db, where) {
    const held = await readGrants(db, where.schema, where.table ?? '')
    // A privilege held on columns is a row for each column: they are one privilege here.
    const rows = new Map<string, GrantRow>()
    for (const grant of held) {
      const key = `${grant.grantee}\0${grant.privilege}`
      const row = rows.get(key) ?? {
        grantee: grant.grantee,
        privilege: grant.privilege,
        columns: [],
        grantable: grant.grantable,
      }
      if (grant.column) row.columns.push(grant.column)
      rows.set(key, row)
    }
    return [...rows.values()]
  },
  key: (row) => `${row.grantee}\0${row.privilege}`,
  columns: [
    { source: 'grantee', label: 'Role' },
    { source: 'privilege', label: 'Privilege', mark: holdOf },
    { source: 'grantable', label: 'With grant option' },
  ],
  fields: (ctx) => {
    const columns = ctx.catalog.columns
      .filter(
        (one) => one.schema === ctx.where.schema && one.table === ctx.where.table && one.can_select
      )
      .map((one) => [one.name, one.name] as const)
    const roles = [
      ['PUBLIC', 'PUBLIC'] as const,
      ...ctx.catalog.roles.map((role) => [role.name, role.name] as const),
    ]
    return [
      { name: 'grantee', label: 'Role', kind: 'chooser', choices: roles, locked: ctx.changing },
      {
        name: 'privilege',
        label: 'Privilege',
        kind: 'choice',
        choices: choices(
          'SELECT',
          'INSERT',
          'UPDATE',
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER'
        ),
        locked: ctx.changing,
      },
      {
        name: 'held',
        label: 'What it holds',
        kind: 'choice',
        choices: choices('none', 'all', 'columns'),
      },
      {
        name: 'columns',
        label: 'The columns it is limited to',
        kind: 'chooser',
        choices: columns,
        many: true,
      },
    ]
  },
  // Only what may be granted may be granted: PostgreSQL says who may grant it.
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_grant,
  defaults: (_where, row) => ({
    grantee: row?.grantee ?? '',
    privilege: row?.privilege ?? 'SELECT',
    held: row ? (row.columns.length ? 'columns' : 'all') : 'all',
    columns: (row?.columns ?? []).join(','),
  }),
  create: (form, where) => {
    const grantee = String(form.grantee ?? '').trim()
    if (!grantee) throw new Error('Choose the role.')
    const held = String(form.held ?? 'all')
    const columns = columnsOf(form.columns)
    if (held === 'none') throw new Error('Choose what it holds.')
    return [
      grantStatement({
        schema: where.schema,
        table: where.table ?? null,
        privileges: [String(form.privilege ?? 'SELECT')],
        grantee,
        columns: held === 'columns' ? columns : undefined,
      }),
    ]
  },
  update: (form, where, row) => {
    const held = String(form.held ?? 'all')
    const wanted = held === 'none' ? 'none' : held === 'columns' ? columnsOf(form.columns) : 'all'
    const change: GrantChange = {
      schema: where.schema,
      table: where.table ?? '',
      grantee: row.grantee,
      held: { [row.privilege]: { whole: !row.columns.length, columns: row.columns } },
      wanted: { [row.privilege]: wanted },
    }
    return grantChangeStatements(change)
  },
  remove: (row, where) => [
    grantStatement(
      {
        schema: where.schema,
        table: where.table ?? null,
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
  ],
}
