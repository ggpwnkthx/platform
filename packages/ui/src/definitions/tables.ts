import {
  type MetadataRow,
  carried,
  commentTableStatement,
  createTableStatements,
  dropTableStatement,
  itemMetadata,
  kindName,
  ownerOf,
  renameTableStatement,
} from '@platform/core'
import type { Kind } from './kinds.ts'

/** The tables of a schema. */
export interface TableRow {
  schema: string
  name: string
  kind: string
  owner: string
  rls: boolean
  comment: string | null
  system: boolean
  can_alter: boolean
  can_grant: boolean
  /** What the owner has said of it: the metadata rows. */
  said: MetadataRow[]
}

export const tables: Kind<TableRow> = {
  name: 'tables',
  noun: 'table',
  title: 'Tables',
  note: 'The tables this schema holds. Each is read the same way: the rows of a table, and a row of its own.',
  empty: 'This schema holds no table that you may see.',
  async read(db, where, ctx) {
    const said = await itemMetadata(db, where.schema)
    return ctx.catalog.tables
      .filter(
        (table) => table.schema === where.schema && (!where.table || table.name === where.table)
      )
      .map((table) => ({
        schema: table.schema,
        name: table.name,
        kind: table.kind,
        owner: table.owner,
        rls: table.rls,
        comment: table.comment,
        system: table.system,
        can_alter: table.can_alter,
        can_grant: table.can_grant,
        said: said.filter((one) => one.scope === 'table' && one.table_name === table.name),
      }))
  },
  key: (row) => row.name,
  // A table of a schema is a place: it leads to the table's own definition.
  to: (row, where) => (where.table ? null : `/schemas/${row.schema}/${row.name}`),
  columns: [
    { source: 'name', label: 'Table' },
    { source: 'kind', label: 'Kind' },
    { source: 'owner', label: 'Owner' },
    { source: 'comment', label: 'Note' },
  ],
  fields: (ctx) => [
    { name: 'name', label: 'Name', kind: 'text' },
    { name: 'note', label: 'Note', kind: 'long' },
    {
      name: 'owner',
      label: 'Owner',
      kind: 'chooser',
      choices: ctx.catalog.roles.map((role) => [role.name, role.name] as const),
    },
  ],
  may: (where, ctx) =>
    !!ctx.catalog.schemas.find((schema) => schema.name === where.schema)?.can_alter,
  mayRow: (row) => row.can_alter,
  defaults: (_where, row) => ({
    name: row?.name ?? '',
    note: row?.comment ?? '',
    owner: row?.owner ?? '',
  }),
  create: (form, where) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name the table.')
    const out = createTableStatements(where.schema, name)
    const note = String(form.note ?? '').trim()
    if (note) out.push(commentTableStatement(where.schema, name, note))
    return out
  },
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name the table.')
    const out: string[] = []
    // The rename first: what was said of the table comes with it.
    if (name !== row.name)
      out.push(
        ...carried(
          row.said,
          { schema: where.schema, table: row.name },
          { schema: where.schema, table: name },
          renameTableStatement(where.schema, row.name, name, row.kind)
        )
      )
    const note = String(form.note ?? '').trim()
    if (note !== (row.comment ?? '').trim())
      out.push(commentTableStatement(where.schema, name, note, row.kind))
    const owner = String(form.owner ?? '').trim()
    if (owner && owner !== row.owner)
      out.push(ownerOf({ kind: kindName(row.kind), schema: where.schema, name }, owner))
    return out
  },
  remove: (row, where) => [dropTableStatement(where.schema, row.name, row.kind)],
}
