import {
  deleteStatement,
  insertWithLinksStatement,
  linkStatements,
  type TableColumn,
  updateStatement,
} from '@platform/core'
import type { Statement } from '../change/change.ts'
import type { Schema, UiSchema } from '../form/Form.tsx'
import { wordsOf } from '../ui/words.ts'
import { rendererOf } from './renderers.ts'
import { word } from './staging.ts'
import type { Row, Table } from './table.ts'

/**
 * A row's form, drawn from its table's columns: what PostgreSQL holds of each column says
 * what the input is, and the column's privileges say whether it may be written.
 */
const long = /(^|_)(body|notes?|description|details?|comment|summary)($|_)/
const isList = (c: TableColumn) => /\[\]$/.test(c.column?.type ?? '')

function formColumns(t: Table, made: boolean) {
  return t.columns.filter((c) => {
    if (c.link) return c.link.kind === 'links'
    if (!c.column || c.system || c.views.row === 'hide') return false
    return made ? c.column.can_insert || c.computed : c.column.can_select || c.column.can_update
  })
}

function fieldOf(c: TableColumn): { schema: Schema; ui: UiSchema } {
  const ui: UiSchema = {}
  if (c.link) {
    ui['ui:widget'] = 'links'
    ui['ui:options'] = { path: c.link.path }
    return { schema: { type: 'array', title: c.label, items: { type: 'string' } }, ui }
  }
  const description = c.column?.comment ?? undefined
  const base: Schema = { title: c.label, description }
  if (c.relation) {
    ui['ui:widget'] = 'relation'
    ui['ui:options'] = {
      target: {
        schema: c.relation.target_schema,
        table: c.relation.target_table,
        column: c.relation.target_column,
      },
    }
    return { schema: { ...base, type: 'string' }, ui }
  }
  if (c.choices) return { schema: { ...base, type: 'string', enum: c.choices }, ui }
  if (isList(c)) {
    ui['ui:widget'] = 'tags'
    return { schema: { ...base, type: 'array', items: { type: 'string' } }, ui }
  }
  switch (c.kind) {
    case 'boolean':
      return { schema: { ...base, type: 'boolean' }, ui }
    case 'integer':
      return { schema: { ...base, type: 'integer' }, ui }
    case 'date':
      return { schema: { ...base, type: 'string', format: 'date' }, ui }
    case 'moment':
      return { schema: { ...base, type: 'string', format: 'date-time' }, ui }
    case 'json':
      // The document is drawn by the JSON editor, which holds the document as it is. The
      // field says a string, because a field of a form must have a type for the form to
      // draw it at all: a field without one is not drawn, it is only complained about.
      ui['ui:widget'] = 'json'
      return { schema: { ...base, type: 'string' }, ui }
    default:
      if (long.test(c.name)) ui['ui:widget'] = 'textarea'
      return { schema: { ...base, type: 'string' }, ui }
  }
}

export function rowForm(
  t: Table,
  made: boolean,
  row: Row = {}
): { schema: Schema; uiSchema: UiSchema } {
  const properties: Record<string, Schema> = {}
  const uiSchema: UiSchema = { 'ui:order': formColumns(t, made).map((c) => c.name) }
  const required: string[] = []
  for (const c of formColumns(t, made)) {
    const { schema, ui } = fieldOf(c)
    const locked =
      c.computed ||
      c.views.row === 'readonly' ||
      (c.link && !t.mayLink[c.name]) ||
      (c.column && !(made ? c.column.can_insert : c.column.can_update))
    // A value the site draws its own way is drawn by the site's renderer. A value that is
    // written is written through it: a renderer draws, and it may write too.
    const drawn = rendererOf(c, 'row')
    if (drawn) {
      ui['ui:widget'] = 'rendered'
      ui['ui:options'] = {
        renderer: drawn.choice.renderer,
        options: drawn.choice.options,
        column: c,
        row,
      }
    }
    if (locked) ui['ui:readonly'] = true
    properties[c.name] = schema
    uiSchema[c.name] = ui
    if (made && c.column?.required && !c.column.default && !c.computed) required.push(c.name)
  }
  return { schema: { type: 'object', properties, required }, uiSchema }
}

/** A value as the form holds it: a moment as ISO time, a number as a number, nothing left out. */
export function toForm(t: Table, row: Row): Row {
  const out: Row = {}
  for (const c of t.columns) {
    const value = row[c.name]
    if (value === null || value === undefined) continue
    if (c.kind === 'moment') out[c.name] = new Date(String(value)).toISOString()
    else if (c.kind === 'number') out[c.name] = String(value)
    else out[c.name] = value
  }
  return out
}

/**
 * A kept version's values, put back into the form: the columns the reader may change. Nothing
 * is written until the form is saved, through the same statement as any other change.
 */
export function putBack(t: Table, value: Row, kept: Row): Row {
  const was = toForm(t, kept)
  const next = { ...value }
  for (const c of formColumns(t, false)) {
    if (c.link?.kind === 'links' || c.computed || c.views.row === 'readonly') continue
    if (!c.column?.can_update || !(c.name in kept)) continue
    if (was[c.name] === undefined) delete next[c.name]
    else next[c.name] = was[c.name]
  }
  return next
}

/** The columns that changed between what was read and what the form holds. */
function changes(t: Table, before: Row, after: Row, made: boolean): Row {
  const out: Row = {}
  for (const c of formColumns(t, made)) {
    if (c.link || c.computed || c.views.row === 'readonly') continue
    if (!(made ? c.column?.can_insert : c.column?.can_update)) continue
    const was = before[c.name] ?? null
    const now = after[c.name] ?? null
    if (JSON.stringify(was) !== JSON.stringify(now))
      out[c.name] = c.kind === 'json' && now !== null ? JSON.stringify(now) : now
  }
  return out
}

/** The statements that write a row: an INSERT with its links, or an UPDATE and the links' difference. */
export function rowStatements(t: Table, before: Row, after: Row, id: string | null): Statement[] {
  const links = t.columns.filter((c) => c.link?.kind === 'links' && t.mayLink[c.name])
  const values = changes(t, before, after, id === null)
  if (id === null)
    return [
      insertWithLinksStatement(
        t.schema,
        t.table,
        values,
        links.map((c) => ({ path: c.link!.path, ids: (after[c.name] as string[]) ?? [] }))
      ),
    ]
  const out: Statement[] = []
  if (Object.keys(values).length)
    out.push({
      ...updateStatement(t.schema, t.table, id, values, before.version as number),
      changesARow: true,
    })
  for (const c of links) {
    const was = (before[c.name] as string[]) ?? []
    const now = (after[c.name] as string[]) ?? []
    out.push(
      ...linkStatements(
        c.link!.path,
        id,
        now.filter((x) => !was.includes(x)),
        was.filter((x) => !now.includes(x))
      )
    )
  }
  return out
}

/**
 * What a row's form writes, in words: each column it changes, what it was and what it is.
 * The links a row is given or loses are rows of their own, and are left to the statements.
 */
export function rowSaid(
  t: Table,
  before: Row,
  after: Row,
  id: string | null,
  name: string
): string[] {
  const label = (column: string) => t.columns.find((c) => c.name === column)?.label ?? column
  const values = changes(t, before, after, id === null)
  const cells = Object.entries(values).map(([column, now]) =>
    id === null
      ? `${label(column)} ${word(now)}`
      : `${label(column)}: ${word(before[column])} → ${word(now)}`
  )
  if (id === null)
    return [`Make ${name}${cells.length ? `: ${cells.join(', ')}` : ' with the defaults'}`]
  return cells.length ? [`${name} — ${cells.join('; ')}`] : []
}

/** What a row is called in words: what the table knows it by, or its key. */
export const rowName = (t: Table, row: Row, id: string | null) =>
  id === null ? `a new row of ${t.table}` : (t.label ? wordsOf(row[t.label]) : '') || id

export const removeStatement = (t: Table, row: Row): Statement => ({
  ...deleteStatement(t.schema, t.table, String(row.id), row.version as number),
  changesARow: true,
})
