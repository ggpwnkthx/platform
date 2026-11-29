import {
  type MetadataRow,
  carried,
  dropSchemaStatement,
  grantStatement,
  itemMetadata,
  ownerOf,
  renameSchemaStatement,
  schemaStatement,
} from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/** A schema of the database: what it is, and who owns it. */
export interface SchemaRow {
  name: string
  owner: string
  kind: string
  can_create: boolean
  can_alter: boolean
  can_grant: boolean
  /** What the owner has said of it: the metadata rows. */
  said: MetadataRow[]
}

/** Who may use a schema: USAGE lets a role look up objects in it, CREATE lets it make them. */
export interface SchemaPrivilegeRow {
  role: string
  usage: boolean
  create: boolean
}

export const schemas: Kind<SchemaRow> = {
  name: 'schemas',
  noun: 'schema',
  title: 'Schemas',
  note: 'The schemas of the database. One is in view at a time.',
  empty: 'There is no schema here that you may see.',
  async read(db, where, ctx) {
    const said = await itemMetadata(db, where.schema)
    return ctx.catalog.schemas
      .filter((schema) => !where.name || schema.name === where.name)
      .map((schema) => ({
        name: schema.name,
        owner: schema.owner,
        kind: schema.kind,
        can_create: schema.can_create,
        can_alter: schema.can_alter,
        can_grant: schema.can_grant,
        said: said.filter((one) => one.scope === 'schema' && !one.table_name),
      }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Schema' },
    { source: 'owner', label: 'Owner' },
    { source: 'kind', label: 'Kind' },
  ],
  fields: (ctx) => [
    { name: 'name', label: 'Name', kind: 'text' },
    {
      name: 'owner',
      label: 'Owner',
      kind: 'chooser',
      choices: ctx.catalog.roles.map((role) => [role.name, role.name] as const),
    },
  ],
  may: (_where, ctx) => ctx.identity.can_create_schema,
  mayRow: (row) => row.can_alter,
  defaults: (_where, row) => ({ name: row?.name ?? '', owner: row?.owner ?? '' }),
  create: (form) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name the schema.')
    return [schemaStatement(name, String(form.owner ?? '').trim() || null)]
  },
  update: (form, _where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name the schema.')
    const out: string[] = []
    if (name !== row.name)
      out.push(
        ...carried(
          row.said,
          { schema: row.name },
          { schema: name },
          renameSchemaStatement(row.name, name)
        )
      )
    const owner = String(form.owner ?? '').trim()
    if (owner && owner !== row.owner) out.push(ownerOf({ kind: 'schema', name }, owner))
    return out
  },
  remove: (row) => [dropSchemaStatement(row.name)],
}

/** Who may use the schema in view: the roles, and what each of them holds of it. */
export const schemaPrivileges: Kind<SchemaPrivilegeRow> = {
  name: 'schema privileges',
  noun: 'privilege',
  title: 'Privileges',
  note: 'USAGE lets a role look up the objects in this schema; CREATE lets it make them. The privileges on each table are granted on that table.',
  empty: 'No role but its owner holds USAGE or CREATE on this schema.',
  async read(db, where) {
    const found = await db.query<SchemaPrivilegeRow>('SELECT * FROM platform.schema_reach($1)', [
      where.schema,
    ])
    return found.rows.filter((one: SchemaPrivilegeRow) => one.usage || one.create)
  },
  key: (row) => row.role,
  columns: [
    { source: 'role', label: 'Role' },
    { source: 'usage', label: 'Usage' },
    { source: 'create', label: 'Create' },
  ],
  fields: [
    {
      name: 'held',
      label: 'What it holds',
      kind: 'choice',
      choices: choices('none', 'usage', 'create', 'usage and create'),
    },
  ],
  defaults: (_where, row) => ({
    held:
      row?.usage && row?.create
        ? 'usage and create'
        : row?.create
          ? 'create'
          : row?.usage
            ? 'usage'
            : 'none',
  }),
  may: (where, ctx) =>
    !!ctx.catalog.schemas.find((schema) => schema.name === where.schema)?.can_grant,
  create: (form, where) => {
    const role = String(form.role ?? '').trim()
    if (!role) throw new Error('Choose the role.')
    const held = String(form.held ?? 'usage')
    const privileges = held === 'none' ? [] : held === 'create' ? ['CREATE'] : ['USAGE']
    if (held === 'usage and create') privileges.push('CREATE')
    if (!privileges.length) throw new Error('Choose what it holds.')
    return [grantStatement({ schema: where.schema, table: null, privileges, grantee: role })]
  },
  update: (form, where, row) => {
    const held = String(form.held ?? 'none')
    const wanted: string[] = held === 'none' ? [] : held === 'create' ? ['CREATE'] : ['USAGE']
    if (held === 'usage and create') wanted.push('CREATE')
    const out: string[] = []
    for (const privilege of ['USAGE', 'CREATE']) {
      const isHeld = privilege === 'USAGE' ? row.usage : row.create
      const isWanted = wanted.includes(privilege)
      if (isHeld === isWanted) continue
      out.push(
        grantStatement(
          { schema: where.schema, table: null, privileges: [privilege], grantee: row.role },
          !isWanted
        )
      )
    }
    return out
  },
  remove: (row, where) => [
    grantStatement(
      { schema: where.schema, table: null, privileges: ['USAGE'], grantee: row.role },
      true
    ),
  ],
}
