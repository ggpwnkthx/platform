import {
  columnPrivileges,
  type DefaultGrantInfo,
  type DefaultObjects,
  defaultObjects,
  defaultPrivilegeStatement,
  type GrantInfo,
  grants,
  grantChangeStatements,
  grantStatement,
  type Held,
  type ObjectGrantInfo,
  type ObjectKind,
  objectGrantStatement,
  objectPrivileges,
  schemaPrivileges,
  tableOf,
  tablePrivileges,
  type Wanted,
} from '@platform/core'
import type { Signed } from '../session/session.ts'
import { choice, fields, flag, type Kind, type Place, roleNames, words } from './kind.ts'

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

/** The privileges each role holds on one table: a privilege whole, or on some of its columns. */
export const tableGrants: Kind<TableGrant, GrantForm> = {
  noun: 'privilege',
  title: 'Privileges',
  note: 'What each role holds on this table: all of a privilege, some columns of it, or none.',
  async read(db, where) {
    const rows = await grants(db, where.schema!, where.table!)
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

// ------------------------------------------------------------------------ schema privileges

type SchemaGrant = Pick<GrantInfo, 'grantee' | 'privilege' | 'grantable'>
/** The privileges each role holds on a schema: one row for each privilege a role holds. */
export const schemaGrants: Kind<
  SchemaGrant,
  { grantee: string; privileges: string[]; grantable: boolean }
> = {
  noun: 'privilege',
  title: 'Privileges on the schema',
  note: 'USAGE lets a role reach what is inside; CREATE lets it make things there.',
  read: (db, where) => grants(db, where.schema!, null),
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
/** The privileges each role holds on the other objects of a schema: sequences, routines, types. */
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
/** What the objects a role makes later start with: its default privileges, by object kind. */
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
