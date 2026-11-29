import { type ColumnDraft, type OnDelete, columnTypes } from '@platform/core'
import type { Ctx } from './kinds.ts'

/** The types a column may be: the platform's own words, and the schema's own types. */
export const typeChoices = (ctx: Ctx) => [
  ...Object.entries(columnTypes).map(([id, name]) => [id, name] as const),
  ['relation', 'uuid REFERENCES another table'] as const,
  ...ctx.catalog.types
    .filter((type) => type.schema === ctx.where.schema && type.kind !== 'c')
    .map((type) => [`${type.schema}.${type.bare}`, `${type.bare} (${type.kind})`] as const),
]

/** The tables of the schema, as a column may point at one of them. */
export const tableChoices = (ctx: Ctx) =>
  ctx.catalog.tables
    .filter((table) => table.schema === ctx.where.schema && !table.system)
    .map((table) => [table.name, table.name] as const)

const said = (value: unknown) => String(value ?? '').trim()
const number = (value: unknown) => {
  const text = String(value ?? '').trim()
  if (!text) return undefined
  const n = Number(text)
  return Number.isFinite(n) ? n : undefined
}

/** The form, as the draft the core reads: one shape, whatever the form asks for. */
export const draft = (form: Record<string, unknown>): ColumnDraft => ({
  name: said(form.name),
  type: said(form.type) || 'text',
  required: !!form.required,
  unique: !!form.unique,
  indexed: !!form.indexed,
  default: said(form.default) || undefined,
  relation: said(form.relation) || null,
  onDelete: (said(form.on_delete) || 'restrict') as OnDelete,
  identity: !!form.identity,
  generated: said(form.generated) || undefined,
  choices: said(form.choices)
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean),
  min: number(form.min),
  max: number(form.max),
  maxLength: number(form.max_length),
  note: said(form.note),
  display_name: said(form.display_name) || null,
  views: {
    list: said(form.view_list) || 'show',
    row: said(form.view_row) || 'show',
    filter: said(form.view_filter) || 'show',
  },
})
