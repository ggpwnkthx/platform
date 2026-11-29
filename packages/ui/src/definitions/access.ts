import {
  type Db,
  type GrantChange,
  type GrantInfo,
  dropPolicyStatement,
  grantChangeStatements,
  grantStatement,
  policyStatement,
} from '@platform/core'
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

/** The row policies of a table: the rules that hold its rows to the reader. */
export interface PolicyRow {
  name: string
  permissive: string
  roles: string[]
  command: string
  using: string | null
  check: string | null
  applies: boolean
}

/** The grants of every kind, as the ACLs hold them. */
export async function readGrants(db: Db, schema: string, table: string): Promise<GrantInfo[]> {
  const found = await db.query<GrantInfo>(
    `SELECT * FROM platform.access_grants WHERE schema = $1 AND "table" = $2`,
    [schema, table]
  )
  return found.rows
}

/** The policies of a table, as the reader may see them. */
export async function readPolicies(db: Db, schema: string, table: string): Promise<PolicyRow[]> {
  const found = await db.query<PolicyRow>(
    `SELECT * FROM platform.access_policies WHERE schema = $1 AND "table" = $2 ORDER BY 3, 2`,
    [schema, table]
  )
  return found.rows
}

/** The marks of a privilege: the whole of it, some of it, or none of it. */
export const holdOf = (row: GrantRow): 'all' | 'some' | 'none' => {
  if (!row.columns.length) return 'all'
  return row.columns.length ? 'some' : 'none'
}

export const grants: Kind<GrantRow> = {
  name: 'grants',
  noun: 'privilege',
  title: 'Privileges',
  note: 'What each role holds on this table. A privilege held on some of its columns is held on half of it.',
  empty: 'No role holds anything on this table that you may see.',
  async read(db, where) {
    const held = await readGrants(db, where.schema, where.table ?? '')
    return held.map((grant) => ({
      grantee: grant.grantee,
      privilege: grant.privilege,
      columns: grant.column ? [grant.column] : [],
      grantable: grant.grantable,
    }))
  },
  key: (row) => `${row.grantee}\0${row.privilege}`,
  columns: [
    { source: 'grantee', label: 'Role' },
    { source: 'privilege', label: 'Privilege', mark: holdOf },
    { source: 'grantable', label: 'With grant option' },
  ],
  fields: [
    { name: 'privilege', label: 'Privilege', kind: 'text' },
    { name: 'grantee', label: 'Role', kind: 'text' },
  ],
  defaults: () => ({ privilege: 'SELECT', grantee: '' }),
  create: (form, where) => [
    grantStatement({
      schema: where.schema,
      table: where.table ?? null,
      privileges: [String(form.privilege ?? 'SELECT')],
      grantee: String(form.grantee ?? ''),
    }),
  ],
  update: (form, where, row) => {
    const wanted = String(form.privilege ?? row.privilege)
    const change: GrantChange = {
      schema: where.schema,
      table: where.table ?? '',
      grantee: row.grantee,
      held: { [row.privilege]: { whole: !row.columns.length, columns: row.columns } },
      wanted: { [row.privilege]: wanted === 'none' ? 'none' : 'all' },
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

export const policies: Kind<PolicyRow> = {
  name: 'policies',
  noun: 'policy',
  title: 'Row policies',
  note: 'The rules that hold a table’s rows to the reader. PostgreSQL judges the expression, and the page does not parse it.',
  empty: 'This table holds no policy that you may see.',
  async read(db, where) {
    return await readPolicies(db, where.schema, where.table ?? '')
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Policy' },
    { source: 'command', label: 'Command' },
    { source: 'permissive', label: 'Permissive' },
    { source: 'roles', label: 'Roles' },
  ],
  fields: [
    { name: 'name', label: 'Name', kind: 'text' },
    {
      name: 'command',
      label: 'Command',
      kind: 'choice',
      choices: ['ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE'],
    },
    {
      name: 'permissive',
      label: 'Permissive',
      kind: 'choice',
      choices: ['PERMISSIVE', 'RESTRICTIVE'],
    },
    { name: 'roles', label: 'Roles', kind: 'text' },
    { name: 'using', label: 'USING', kind: 'long' },
    { name: 'check', label: 'WITH CHECK', kind: 'long' },
  ],
  defaults: () => ({
    name: '',
    command: 'ALL',
    permissive: 'PERMISSIVE',
    roles: 'public',
    using: 'true',
    check: 'true',
  }),
  create: (form, where) => [
    policyStatement({
      schema: where.schema,
      table: where.table ?? '',
      name: String(form.name ?? ''),
      permissive: form.permissive !== 'RESTRICTIVE',
      command: (String(form.command ?? 'ALL') as 'ALL') || 'ALL',
      roles: String(form.roles ?? '')
        .split(',')
        .map((one) => one.trim())
        .filter(Boolean),
      using: String(form.using ?? ''),
      check: String(form.check ?? ''),
    }),
  ],
  // The policy goes; the rows it held stay, and the table's other rules hold them.
  remove: (row, where) => [dropPolicyStatement(where.schema, where.table ?? '', row.name)],
}
