import {
  type Db,
  createRoleStatements,
  dropRoleStatement,
  membershipStatement,
  platformUsers,
  reservedRole,
  roleAttributesStatement,
} from '@platform/core'
import type { Kind } from './kinds.ts'

/**
 * Who there is: PostgreSQL's roles and their memberships, as the caller may see them. A role
 * is a name and what it holds; a membership is a role and a member of it.
 */
export interface RoleRow {
  name: string
  login: boolean
  inherit: boolean
  create_role: boolean
  bypass_rls: boolean
  superuser: boolean
  connection_limit: number
  admits: boolean
}

export interface MembershipRow {
  role: string
  member: string
  admin_option: boolean
  inherit_option: boolean
  set_option: boolean
}

/** The roles the caller may see. */
export async function readRoles(db: Db): Promise<RoleRow[]> {
  const found = await db.query<RoleRow>(
    `SELECT r.*, pg_has_role(r.name::name, 'MEMBER WITH ADMIN OPTION') AS admits
       FROM platform.visible_roles() r`
  )
  return found.rows
}

/** The memberships the caller may see. */
export async function readMemberships(db: Db): Promise<MembershipRow[]> {
  const found = await db.query<MembershipRow>('SELECT * FROM platform.visible_memberships()')
  return found.rows
}

export const roles: Kind<RoleRow> = {
  name: 'roles',
  noun: 'role',
  title: 'Roles',
  note: "PostgreSQL's roles: the people who sign in, and the groups that hold what they may do.",
  empty: 'There is no role here that you may see.',
  async read(db) {
    return await readRoles(db)
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Role' },
    { source: 'login', label: 'Signs in' },
    { source: 'inherit', label: 'Inherits' },
    { source: 'create_role', label: 'Creates roles' },
    { source: 'connection_limit', label: 'Sessions' },
  ],
  fields: [
    { name: 'name', label: 'Name', kind: 'text' },
    { name: 'login', label: 'May sign in', kind: 'boolean' },
    { name: 'inherit', label: 'Inherits its groups', kind: 'boolean' },
    { name: 'connection_limit', label: 'Sessions at once', kind: 'number' },
  ],
  defaults: () => ({ name: '', login: false, inherit: true, connection_limit: -1 }),
  // Only the operator may make a role: PostgreSQL says who may.
  may: (_where, ctx) => ctx.identity.is_operator,
  mayRow: (row, _where, ctx) => ctx.identity.is_operator && row.admits && !reservedRole(row.name),
  create: (form) => createRoleStatements({ name: String(form.name ?? ''), login: !!form.login }),
  update: (form, _where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name the role.')
    if (reservedRole(name)) throw new Error('That name is the platform’s own.')
    const limit = Number(form.connection_limit ?? -1)
    const words = roleAttributesStatement(
      name,
      {
        login: row.login,
        create_role: row.create_role,
        inherit: row.inherit,
        connection_limit: row.connection_limit,
      },
      {
        login: !!form.login,
        create_role: row.create_role,
        inherit: !!form.inherit,
        connection_limit: limit,
      }
    )
    return words ? [words] : []
  },
  remove: (row) => [dropRoleStatement(row.name)],
}

/** The members of a role: the people and the groups it holds. */
export const memberships: Kind<MembershipRow> = {
  name: 'memberships',
  noun: 'member',
  title: 'Members',
  note: 'Who is in a group. PostgreSQL keeps the membership, and who may add to it.',
  empty: 'This group has no member that you may see.',
  async read(db, where) {
    const held = await readMemberships(db)
    return held.filter((one) => one.role === where.name)
  },
  key: (row) => row.member,
  columns: [
    { source: 'member', label: 'Member' },
    { source: 'admin_option', label: 'Admits' },
    { source: 'inherit_option', label: 'Inherits' },
    { source: 'set_option', label: 'Sets' },
  ],
  fields: [
    { name: 'member', label: 'Member', kind: 'text' },
    { name: 'admin_option', label: 'May admit others', kind: 'boolean' },
  ],
  defaults: () => ({ member: '', admin_option: false }),
  // Only the roles the reader may admit members to may be given a member.
  may: (where, ctx) => ctx.identity.admits.includes(where.name ?? ''),
  mayRow: (row, _where, ctx) => ctx.identity.admits.includes(row.role),
  create: (form, where) => [
    membershipStatement({
      role: where.name ?? '',
      member: String(form.member ?? ''),
      admin: !!form.admin_option,
    }),
  ],
  remove: (row, where) => [
    membershipStatement({ role: where.name ?? '', member: row.member }, true),
  ],
}

/** The group every person who signs in is in. */
export const everyone = platformUsers
