import {
  type ColumnDraft,
  type ColumnRenderers,
  type ColumnViews,
  type RelationInfo,
  columnChange,
  dropColumnStatement,
} from '@platform/core'
import { resolveColumns } from '../columns/resolve.ts'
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
  said: { key: string; value: unknown }[]
}

export const columns: Kind<ColumnRow> = {
  name: 'columns',
  noun: 'column',
  title: 'Columns',
  note: "PostgreSQL holds each column's data type, default and constraints. Its display name and its views are metadata the table's owner keeps.",
  empty: 'This table has no column that you may reach.',
  async read(_db, where, ctx) {
    const rows = await resolveColumns(
      ctx.catalog,
      where.schema,
      where.table ?? '',
      [],
      ctx.presentations
    )
    return rows
      .filter((column) => column.column)
      .map((column) => ({
        name: column.name,
        label: column.label,
        type_name: column.column!.type,
        required: column.column!.required,
        system: column.system,
        computed: column.computed,
        default: column.column!.default,
        note: column.column!.comment,
        choices: column.choices,
        relation: column.relation ?? null,
        views: column.views,
        renderers: column.renderers,
        said: [],
      }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Column' },
    { source: 'type_name', label: 'Type' },
    { source: 'required', label: 'Required' },
  ],
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
  fields: [
    { name: 'name', label: 'Name', kind: 'text' },
    { name: 'type', label: 'Type', kind: 'text' },
    { name: 'required', label: 'Required', kind: 'boolean' },
    { name: 'note', label: 'Note', kind: 'long' },
  ],
  defaults: (_where, row) => ({
    name: row?.name ?? '',
    type: row?.type_name ?? 'text',
    required: row?.required ?? false,
    note: row?.note ?? '',
  }),
  create: (form, where) => columnChange(where, form as unknown as ColumnDraft),
  update: (form, where, row) => columnChange(where, form as unknown as ColumnDraft, row as never),
  remove: (row, where) => [dropColumnStatement(where.schema, where.table ?? '', row.name)],
}
