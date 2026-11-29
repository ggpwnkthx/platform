import { type Db, dropPolicyStatement, policyStatement } from '@platform/core'
import { choices } from './fields.tsx'
/** The policies of a table, as the reader may see them. */
export async function readPolicies(db: Db, schema: string, table: string): Promise<PolicyRow[]> {
  const found = await db.query<PolicyRow>(
    `SELECT * FROM platform.access_policies WHERE schema = $1 AND "table" = $2 ORDER BY 3, 2`,
    [schema, table]
  )
  return found.rows
}
import type { Kind } from './kinds.ts'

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
      choices: choices('ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE'),
    },
    {
      name: 'permissive',
      label: 'Permissive',
      kind: 'choice',
      choices: choices('PERMISSIVE', 'RESTRICTIVE'),
    },
    { name: 'roles', label: 'Roles', kind: 'text' },
    { name: 'using', label: 'USING', kind: 'long' },
    { name: 'check', label: 'WITH CHECK', kind: 'long' },
  ],
  // Only the owner of the table may write the rules that hold its rows.
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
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
  // A policy is changed by taking it away and making it again: PostgreSQL holds the rules
  // it is given, and the reader is shown both of them.
  update: (form, where, row) => [
    dropPolicyStatement(where.schema, where.table ?? '', row.name),
    policyStatement({
      schema: where.schema,
      table: where.table ?? '',
      name: String(form.name ?? '') || row.name,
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
