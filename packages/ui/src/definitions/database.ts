import { databaseGrantStatement } from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/** Who may connect to the database, make schemas in it, and make temporary tables. */
export interface DatabasePrivilegeRow {
  grantee: string
  privilege: string
  grantable: boolean
}

export const databasePrivileges: Kind<DatabasePrivilegeRow> = {
  name: 'database privileges',
  noun: 'privilege',
  title: 'Database privileges',
  note: 'CONNECT lets a role connect to this database; CREATE lets it create schemas; TEMPORARY lets it create temporary tables.',
  empty: 'No role but the database’s owner holds a privilege on it.',
  async read(db) {
    const found = await db.query<DatabasePrivilegeRow>(
      'SELECT * FROM platform.access_database_grants ORDER BY 1, 2'
    )
    return found.rows
  },
  key: (row) => `${row.grantee}\0${row.privilege}`,
  columns: [
    { source: 'grantee', label: 'Role' },
    { source: 'privilege', label: 'Privilege' },
    { source: 'grantable', label: 'With grant option' },
  ],
  fields: (ctx) => [
    {
      name: 'grantee',
      label: 'Role',
      kind: 'chooser',
      choices: [
        ['PUBLIC', 'PUBLIC'] as const,
        ...ctx.catalog.roles.map((role) => [role.name, role.name] as const),
      ],
    },
    {
      name: 'privilege',
      label: 'Privilege',
      kind: 'choice',
      choices: choices('CONNECT', 'CREATE', 'TEMPORARY'),
    },
    {
      name: 'held',
      label: 'What it holds',
      kind: 'choice',
      choices: choices('none', 'all'),
    },
  ],
  defaults: (_where, row) => ({
    grantee: row?.grantee ?? '',
    privilege: row?.privilege ?? 'CONNECT',
    held: row ? 'all' : 'none',
  }),
  may: (_where, ctx) => ctx.identity.is_operator,
  create: (form, _where, ctx) => {
    const grantee = String(form.grantee ?? '').trim()
    if (!grantee) throw new Error('Choose the role.')
    const privilege = String(form.privilege ?? 'CONNECT')
    return [databaseGrantStatement(ctx.identity.database, { privileges: [privilege], grantee })]
  },
  update: (form, _where, row, ctx) => {
    const held = String(form.held ?? 'none')
    const wanted = held === 'all'
    const privilege = row.privilege
    const isHeld = true
    if (wanted === isHeld) return []
    return [
      databaseGrantStatement(
        ctx.identity.database,
        { privileges: [privilege], grantee: row.grantee },
        true
      ),
    ]
  },
  remove: (row, _where, ctx) => [
    databaseGrantStatement(
      ctx.identity.database,
      { privileges: [row.privilege], grantee: row.grantee },
      true
    ),
  ],
}
