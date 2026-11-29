import {
  type ColumnRenderers,
  type ColumnViews,
  type MetadataRow,
  type RelationInfo,
  columnChange,
  dropColumnStatement,
  itemMetadata,
  onDeleteOf,
  typeNameOf,
} from '@platform/core'
import { resolveColumns } from '../columns/resolve.ts'
import { choices, type Field } from './fields.tsx'
import { draft, tableChoices, typeChoices } from './column-form.ts'
import type { Kind } from './kinds.ts'

/** The columns of a table, as the catalog and the owner describe them. */
export interface ColumnRow {
  name: string
  label: string
  type_name: string
  required: boolean
  system: boolean
  computed: boolean
  default: string | null
  note: string | null
  choices: string[] | null
  relation: RelationInfo | null
  views: ColumnViews
  renderers: ColumnRenderers
  said: MetadataRow[]
  /** Whether a unique key holds it alone. */
  unique: boolean
  /** Whether an index is made over it. */
  indexed: boolean
  /** Numbered by PostgreSQL, or computed by it. */
  identity: string | null
  generated: string | null
}

export const columns: Kind<ColumnRow> = {
  name: 'columns',
  noun: 'column',
  title: 'Columns',
  note: "PostgreSQL holds each column's data type, default and constraints. Its display name and its views are metadata the table's owner keeps.",
  empty: 'This table has no column that you may reach.',
  async read(db, where, ctx) {
    const rows = await resolveColumns(
      ctx.catalog,
      where.schema,
      where.table ?? '',
      [],
      ctx.presentations
    )
    const said = await itemMetadata(db, where.schema, where.table)
    return rows
      .filter((column) => column.column)
      .map((column) => {
        const info = column.column!
        const of = (one: { schema: string; table: string }) =>
          one.schema === where.schema && one.table === where.table
        return {
          name: column.name,
          label: column.label,
          type_name: info.type,
          required: info.required,
          system: column.system,
          computed: column.computed,
          default: info.default,
          note: info.comment,
          choices: column.choices,
          relation: column.relation ?? null,
          views: column.views,
          renderers: column.renderers,
          said: said.filter((one) => one.scope === 'column' && one.column_name === column.name),
          unique: ctx.catalog.constraints.some(
            (one) =>
              of(one) &&
              one.type === 'u' &&
              one.columns.length === 1 &&
              one.columns[0] === column.name
          ),
          indexed: ctx.catalog.indexes.some(
            (one) =>
              of(one) && !one.primary && one.columns.length === 1 && one.columns[0] === column.name
          ),
          identity: info.identity,
          generated: info.generated,
        }
      })
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Column' },
    { source: 'type_name', label: 'Type' },
    { source: 'required', label: 'Required' },
    { source: 'default', label: 'Default' },
  ],
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
  fields: (ctx) => {
    const fields: Field[] = [
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'type', label: 'Type', kind: 'chooser', choices: typeChoices(ctx) },
      { name: 'required', label: 'Required (NOT NULL)', kind: 'boolean' },
      { name: 'unique', label: 'Unique', kind: 'boolean' },
      { name: 'indexed', label: 'Indexed', kind: 'boolean' },
      { name: 'default', label: 'Default, in SQL', kind: 'text' },
      { name: 'relation', label: 'References', kind: 'chooser', choices: tableChoices(ctx) },
      {
        name: 'on_delete',
        label: 'When the row it points at goes',
        kind: 'choice',
        choices: choices('restrict', 'cascade', 'set_null'),
      },
      { name: 'identity', label: 'Numbered by PostgreSQL', kind: 'boolean' },
      { name: 'generated', label: 'Generated, in SQL', kind: 'text' },
      { name: 'choices', label: 'The values a check holds it to', kind: 'text' },
      { name: 'min', label: 'The least', kind: 'number' },
      { name: 'max', label: 'The greatest', kind: 'number' },
      { name: 'max_length', label: 'The longest', kind: 'number' },
      { name: 'note', label: 'Note', kind: 'long' },
      { name: 'display_name', label: 'Name in the interface', kind: 'text' },
      { name: 'view_list', label: 'In the grid', kind: 'choice', choices: choices('show', 'hide') },
      {
        name: 'view_row',
        label: 'In the row form',
        kind: 'choice',
        choices: choices('show', 'hide', 'readonly'),
      },
      {
        name: 'view_filter',
        label: 'In the filters',
        kind: 'choice',
        choices: choices('show', 'hide'),
      },
    ]
    return fields
  },
  defaults: (_where, row) => ({
    name: row?.name ?? '',
    type: row ? typeNameOf(row.type_name) : 'text',
    required: row?.required ?? false,
    unique: row?.unique ?? false,
    indexed: row?.indexed ?? false,
    default: row?.default ?? '',
    relation: row?.relation?.target_table ?? '',
    on_delete: row?.relation ? onDeleteOf(row.relation.on_delete) : 'restrict',
    identity: !!row?.identity,
    generated: row?.generated ?? '',
    choices: (row?.choices ?? []).join(', '),
    min: null,
    max: null,
    max_length: null,
    note: row?.note ?? '',
    display_name: row && row.label !== row.name ? row.label : '',
    view_list: row?.views.list ?? 'show',
    view_row: row?.views.row ?? 'show',
    view_filter: row?.views.filter ?? 'show',
  }),
  create: (form, where) => columnChange(where, draft(form)),
  update: (form, where, row) => columnChange(where, draft(form), row),
  remove: (row, where) => {
    if (row.system) throw new Error(`${row.name} is made with every table, and stays.`)
    return [dropColumnStatement(where.schema, where.table ?? '', row.name)]
  },
}
