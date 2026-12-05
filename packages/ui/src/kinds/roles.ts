import {
  createRoleStatements,
  dropRoleStatement,
  type MembershipInfo,
  membershipStatement,
  reach,
  type ReachInfo,
  reservedRole,
  roleAttributesStatement,
  type RoleInfo,
  roles as readRoles,
} from '@platform/core'
import { choice, fields, flag, type Kind, word } from './kind.ts'

// ------------------------------------------------------------------------------------ roles

type RoleForm = {
  name: string
  login: boolean
  create_role: boolean
  inherit: boolean
  connection_limit: number
}
/** The roles of the database: the people who sign in, and the groups they belong to. */
export const roles: Kind<RoleInfo, RoleForm> = {
  noun: 'role',
  title: 'Roles',
  note: 'A person is a role that signs in; a group is one that does not. Nobody has a password.',
  read: async (db) => (await readRoles(db)).roles,
  key: (row) => row.name,
  open: (row) => ({ to: '/admin/roles', search: { role: row.name } }),
  columns: [
    { key: 'name', title: 'Role' },
    { key: 'login', title: 'Kind', render: (row) => (row.login ? 'person' : 'group') },
    { key: 'superuser', title: 'Superuser', render: (row) => (row.superuser ? 'yes' : '') },
    {
      key: 'connection_limit',
      title: 'Sessions',
      render: (row) => (row.connection_limit < 0 ? 'any' : row.connection_limit),
    },
  ],
  form: (_where, _signed, row) => ({
    schema: fields(
      {
        name: word('Name', {
          description: 'A person is named by the email their sign-in carries.',
        }),
        login: flag('Signs in (a person)'),
        ...(row
          ? {
              create_role: flag('Makes roles'),
              inherit: flag('Uses its groups’ rights'),
              connection_limit: { type: 'integer', title: 'Sessions at once (-1: any)' },
            }
          : {}),
      },
      ['name']
    ),
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    login: row?.login ?? true,
    create_role: row?.create_role ?? false,
    inherit: row?.inherit ?? true,
    connection_limit: row?.connection_limit ?? -1,
  }),
  create: (form) => createRoleStatements({ name: form.name, login: form.login }),
  change: (form, row) => {
    const altered = roleAttributesStatement(row.name, row, form)
    return altered ? [altered] : []
  },
  remove: (row) => [dropRoleStatement(row.name)],
  may: {
    create: (_where, signed) => signed.identity.is_operator,
    change: (row) => row.admits && !reservedRole(row.name),
    remove: (row) => row.admits && !reservedRole(row.name),
  },
}

// ------------------------------------------------------------------------------ memberships

/** Who belongs to one group, and who may admit others to it. */
export const memberships: Kind<MembershipInfo, { member: string; admin: boolean }> = {
  noun: 'member',
  title: 'Members',
  note: 'Who belongs to this group, and who may admit others to it.',
  read: async (db, where) => (await readRoles(db)).memberships.filter((m) => m.role === where.role),
  key: (row) => row.member,
  columns: [
    { key: 'member', title: 'Member' },
    {
      key: 'admin_option',
      title: 'May admit others',
      render: (row) => (row.admin_option ? 'yes' : ''),
    },
    {
      key: 'inherit_option',
      title: 'Uses its rights',
      render: (row) => (row.inherit_option ? 'yes' : ''),
    },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        member: choice(
          'Member',
          signed.catalog.roles.map((r) => r.name)
        ),
        admin: flag('May admit others'),
      },
      ['member']
    ),
  }),
  draft: () => ({ member: '', admin: false }),
  create: (form, where) => [
    membershipStatement({ role: where.role!, member: form.member, admin: form.admin }),
  ],
  remove: (row) => [membershipStatement({ role: row.role, member: row.member }, true)],
  may: { create: (where, signed) => signed.identity.admits.includes(where.role ?? '') },
}

// -------------------------------------------------------------------------- what a role holds

/** What one role holds on every table, as PostgreSQL itself answers it: groups and PUBLIC count. */
export const roleReach: Kind<ReachInfo & { schema: string }> = {
  noun: 'table',
  title: 'What this role holds',
  note: 'PostgreSQL’s own answer for this role, on every table: a right held through a group or PUBLIC counts.',
  async read(db, where, signed) {
    const schemas = signed.catalog.schemas.filter((s) => s.kind === 'user').map((s) => s.name)
    const all = await Promise.all(
      schemas.map(async (schema) =>
        (await reach(db, schema, { role: where.role })).map((r) => ({ ...r, schema }))
      )
    )
    return all.flat()
  },
  key: (row) => `${row.schema}.${row.table}`,
  columns: [
    { key: 'table', title: 'Table', render: (row) => `${row.schema}.${row.table}` },
    { key: 'select', title: 'SELECT' },
    { key: 'insert', title: 'INSERT' },
    { key: 'update', title: 'UPDATE' },
    { key: 'delete', title: 'DELETE', render: (row) => (row.delete ? 'all' : 'none') },
  ],
}
