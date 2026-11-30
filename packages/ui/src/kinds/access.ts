import {
  columnPrivileges,
  type DefaultGrantInfo,
  type DefaultObjects,
  defaultObjects,
  defaultPrivilegeStatement,
  dropPolicyStatement,
  dropRoleStatement,
  type GrantInfo,
  grantChangeStatements,
  grantStatement,
  type Held,
  membershipStatement,
  type MembershipInfo,
  type ObjectGrantInfo,
  type ObjectKind,
  objectGrantStatement,
  objectPrivileges,
  type PolicyInfo,
  policyCommands,
  policyStatement,
  type ReachInfo,
  reach,
  type RoleInfo,
  reservedRole,
  roleAttributesStatement,
  roles as readRoles,
  createRoleStatements,
  schemaPrivileges,
  tablePrivileges,
  tableOf,
  type Wanted,
} from '@platform/core'
import type { Signed } from '../session/session.ts'
import { choice, fields, flag, type Kind, type Place, word, words } from './kind.ts'

const roleNames = (signed: Signed) => ['PUBLIC', ...signed.catalog.roles.map((r) => r.name)]
const mayGrantTable = (where: Place, signed: Signed) =>
  !!tableOf(signed.catalog, where.schema ?? '', where.table ?? '')?.can_grant
const mark = (held?: Held) => (!held ? '' : held.whole ? 'all' : `${held.columns.length} columns`)

// ------------------------------------------------------------------------- table privileges

/** What one role holds on a table: each privilege, on the whole table or on some columns. */
export interface TableGrant {
  grantee: string
  held: Record<string, Held>
}
type GrantForm = { grantee: string } & Record<string, unknown>
const columnsKey = (privilege: string) => `${privilege.toLowerCase()}_columns`

export const tableGrants: Kind<TableGrant, GrantForm> = {
  noun: 'privilege',
  title: 'Privileges',
  note: 'What each role holds on this table: all of a privilege, some columns of it, or none.',
  async read(db, where) {
    const rows = (
      await db.query<GrantInfo>(
        'SELECT * FROM platform.access_grants WHERE schema = $1 AND "table" = $2 ORDER BY grantee, privilege',
        [where.schema, where.table]
      )
    ).rows
    const by = new Map<string, TableGrant>()
    for (const row of rows) {
      const grant = by.get(row.grantee) ?? { grantee: row.grantee, held: {} }
      const held = grant.held[row.privilege] ?? { whole: false, columns: [] }
      if (row.column) held.columns.push(row.column)
      else held.whole = true
      grant.held[row.privilege] = held
      by.set(row.grantee, grant)
    }
    return [...by.values()]
  },
  key: (row) => row.grantee,
  columns: [
    { key: 'grantee', title: 'Role' },
    ...tablePrivileges.map((p) => ({
      key: p,
      title: p,
      render: (row: TableGrant) => mark(row.held[p]),
    })),
  ],
  form: (where, signed, row) => {
    const names = signed.catalog.columns
      .filter((c) => c.schema === where.schema && c.table === where.table)
      .map((c) => c.name)
    const properties: Record<string, object> = row
      ? {}
      : { grantee: choice('Role', roleNames(signed)) }
    for (const p of tablePrivileges) {
      const narrow = (columnPrivileges as readonly string[]).includes(p)
      properties[p] = choice(p, narrow ? ['none', 'all', 'columns'] : ['none', 'all'])
      if (narrow) properties[columnsKey(p)] = words(`${p}: the columns`, names)
    }
    return { schema: fields(properties, ['grantee']) }
  },
  draft: (_where, row) => {
    const form: GrantForm = { grantee: row?.grantee ?? '' }
    for (const p of tablePrivileges) {
      const held = row?.held[p]
      form[p] = !held ? 'none' : held.whole ? 'all' : 'columns'
      form[columnsKey(p)] = held?.columns ?? []
    }
    return form
  },
  create: (form, where) => grantFor(form, where, { grantee: form.grantee, held: {} }),
  change: (form, row, where) => grantFor(form, where, row),
  remove: (row, where) => [
    grantStatement(
      { schema: where.schema!, table: where.table!, privileges: ['ALL'], grantee: row.grantee },
      true
    ),
  ],
  may: { create: mayGrantTable, change: () => true, remove: () => true },
}
function grantFor(form: GrantForm, where: Place, row: TableGrant) {
  const wanted: Record<string, Wanted> = {}
  for (const p of tablePrivileges) {
    const asked = String(form[p] ?? 'none')
    wanted[p] =
      asked === 'columns' ? ((form[columnsKey(p)] as string[]) ?? []) : (asked as 'none' | 'all')
  }
  return grantChangeStatements({
    schema: where.schema!,
    table: where.table!,
    grantee: row.grantee,
    held: row.held,
    wanted,
  })
}

// --------------------------------------------------------------------------------- policies

type PolicyForm = {
  name: string
  command: string
  permissive: boolean
  roles: string[]
  using: string
  check: string
}
export const policies: Kind<PolicyInfo, PolicyForm> = {
  noun: 'policy',
  title: 'Row policies',
  note: 'The rules that hold a table’s rows to the reader. PostgreSQL judges each expression.',
  read: async (db, where) =>
    (
      await db.query<PolicyInfo>(
        'SELECT * FROM platform.access_policies WHERE schema = $1 AND "table" = $2 ORDER BY name',
        [where.schema, where.table]
      )
    ).rows,
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Policy' },
    { key: 'command', title: 'Command' },
    { key: 'roles', title: 'Roles', render: (row) => row.roles.join(', ') },
    { key: 'using', title: 'USING' },
    { key: 'check', title: 'WITH CHECK' },
    { key: 'applies', title: 'Holds you', render: (row) => (row.applies ? 'yes' : '') },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        name: word('Name'),
        command: choice('Command', policyCommands),
        permissive: flag('Permissive (any one permissive policy lets a row through)'),
        roles: words('Roles (none: everyone)', roleNames(signed)),
        using: word('USING: which rows it shows, in SQL'),
        check: word('WITH CHECK: which rows may be written, in SQL'),
      },
      ['name', 'command']
    ),
    uiSchema: { using: { 'ui:widget': 'textarea' }, check: { 'ui:widget': 'textarea' } },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    command: row?.command ?? 'ALL',
    permissive: (row?.permissive ?? 'PERMISSIVE') === 'PERMISSIVE',
    roles: (row?.roles ?? []).filter((r) => r !== 'public'),
    using: row?.using ?? '',
    check: row?.check ?? '',
  }),
  create: (form, where) => [policyOf(form, where)],
  change: (form, row, where) => [
    dropPolicyStatement(where.schema!, where.table!, row.name),
    policyOf(form, where),
  ],
  remove: (row, where) => [dropPolicyStatement(where.schema!, where.table!, row.name)],
  may: {
    create: (where, signed) =>
      !!tableOf(signed.catalog, where.schema ?? '', where.table ?? '')?.can_alter,
    change: () => true,
    remove: () => true,
  },
}
const policyOf = (form: PolicyForm, where: Place) =>
  policyStatement({
    schema: where.schema!,
    table: where.table!,
    name: form.name,
    permissive: form.permissive !== false,
    command: form.command as 'ALL',
    roles: form.roles ?? [],
    using: form.using ?? '',
    check: form.check ?? '',
  })

// ------------------------------------------------------------------------ schema privileges

type SchemaGrant = { grantee: string; privilege: string; grantable: boolean }
export const schemaGrants: Kind<
  SchemaGrant,
  { grantee: string; privileges: string[]; grantable: boolean }
> = {
  noun: 'privilege',
  title: 'Privileges on the schema',
  note: 'USAGE lets a role reach what is inside; CREATE lets it make things there.',
  read: async (db, where) =>
    (
      await db.query<SchemaGrant>(
        'SELECT grantee, privilege, grantable FROM platform.access_grants WHERE schema = $1 AND "table" IS NULL ORDER BY 1, 2',
        [where.schema]
      )
    ).rows,
  key: (row) => `${row.grantee}:${row.privilege}`,
  columns: [
    { key: 'grantee', title: 'Role' },
    { key: 'privilege', title: 'Privilege' },
    { key: 'grantable', title: 'May grant it', render: (row) => (row.grantable ? 'yes' : '') },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        grantee: choice('Role', roleNames(signed)),
        privileges: words('Privileges', schemaPrivileges),
        grantable: flag('May grant it on'),
      },
      ['grantee']
    ),
  }),
  draft: () => ({ grantee: '', privileges: ['USAGE'], grantable: false }),
  create: (form, where) => [
    grantStatement({
      schema: where.schema!,
      table: null,
      privileges: form.privileges,
      grantee: form.grantee,
      withGrantOption: form.grantable,
    }),
  ],
  remove: (row, where) => [
    grantStatement(
      { schema: where.schema!, table: null, privileges: [row.privilege], grantee: row.grantee },
      true
    ),
  ],
  may: {
    create: (where, signed) =>
      !!signed.catalog.schemas.find((s) => s.name === where.schema)?.can_grant,
  },
}

// ---------------------------------------------------------------------------- object grants

type ObjectForm = { objects: string; name: string; privilege: string; grantee: string }
export const objectGrants: Kind<ObjectGrantInfo, ObjectForm> = {
  noun: 'grant',
  title: 'Grants on other objects',
  note: 'USAGE on a sequence or a type, EXECUTE on a routine.',
  read: async (_db, where, signed) =>
    signed.catalog.objectGrants.filter((g) => g.schema === where.schema),
  key: (row) => `${row.objects}:${row.name}:${row.grantee}:${row.privilege}`,
  columns: [
    { key: 'name', title: 'Object' },
    { key: 'objects', title: 'Kind' },
    { key: 'grantee', title: 'Role' },
    { key: 'privilege', title: 'Privilege' },
  ],
  form: (where, signed) => ({
    schema: fields(
      {
        objects: choice('Kind', Object.keys(objectPrivileges)),
        name: choice('Object', [
          ...signed.catalog.sequences
            .filter((s) => s.schema === where.schema)
            .map((s) => `${s.schema}.${s.name}`),
          ...signed.catalog.routines
            .filter((r) => r.schema === where.schema)
            .map((r) => r.signature),
          ...signed.catalog.types.filter((t) => t.schema === where.schema).map((t) => t.name),
        ]),
        privilege: choice('Privilege', ['USAGE', 'SELECT', 'UPDATE', 'EXECUTE']),
        grantee: choice('Role', roleNames(signed)),
      },
      ['objects', 'name', 'privilege', 'grantee']
    ),
  }),
  draft: () => ({ objects: 'SEQUENCE', name: '', privilege: 'USAGE', grantee: '' }),
  create: (form) => [
    objectGrantStatement({
      objects: form.objects as ObjectKind,
      name: form.name,
      privileges: [form.privilege],
      grantee: form.grantee,
    }),
  ],
  remove: (row) => [
    objectGrantStatement(
      {
        objects: row.objects as ObjectKind,
        name: row.name,
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
  ],
  may: {
    create: (where, signed) =>
      !!signed.catalog.schemas.find((s) => s.name === where.schema)?.can_alter,
  },
}

// --------------------------------------------------------------------------- default grants

type DefaultForm = { objects: string; privileges: string[]; grantee: string; schema?: string }
export const defaultGrants: Kind<DefaultGrantInfo, DefaultForm> = {
  noun: 'default grant',
  title: 'Default grants',
  note: 'What everything this role makes later starts with: ALTER DEFAULT PRIVILEGES.',
  read: async (_db, where, signed) =>
    signed.catalog.defaultGrants.filter((g) => g.for_role === where.role),
  key: (row) => `${row.schema}:${row.objects}:${row.grantee}:${row.privilege}`,
  columns: [
    { key: 'objects', title: 'Objects' },
    { key: 'schema', title: 'In schema' },
    { key: 'grantee', title: 'Role' },
    { key: 'privilege', title: 'Privilege' },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        objects: choice('Objects', Object.keys(defaultObjects)),
        privileges: words('Privileges', [...new Set(Object.values(defaultObjects).flat())]),
        grantee: choice('Role', roleNames(signed)),
        schema: choice(
          'Only in schema',
          signed.catalog.schemas.map((s) => s.name)
        ),
      },
      ['objects', 'privileges', 'grantee']
    ),
  }),
  draft: () => ({ objects: 'TABLES', privileges: ['SELECT'], grantee: '' }),
  create: (form, where) => [
    defaultPrivilegeStatement({
      forRole: where.role!,
      schema: form.schema || null,
      objects: form.objects as DefaultObjects,
      privileges: form.privileges,
      grantee: form.grantee,
    }),
  ],
  remove: (row, where) => [
    defaultPrivilegeStatement(
      {
        forRole: where.role!,
        schema: row.schema,
        objects: row.objects as DefaultObjects,
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
  ],
  may: {
    create: (where, signed) =>
      signed.identity.username === where.role || signed.identity.admits.includes(where.role ?? ''),
  },
}

// ------------------------------------------------------------------------------------ roles

type RoleForm = {
  name: string
  login: boolean
  create_role: boolean
  inherit: boolean
  connection_limit: number
}
export const roles: Kind<RoleInfo, RoleForm> = {
  noun: 'role',
  title: 'Roles',
  note: 'A person is a role that signs in; a group is one that does not. Nobody has a password.',
  read: async (db) => (await readRoles(db)).roles,
  key: (row) => row.name,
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
