import { type Db, read } from './db.ts'
import {
  defaultViews,
  type MetadataScope,
  metadataColumns,
  renderersKey,
  type ViewMode,
  viewsKey,
} from './sql/metadata.ts'
export interface MetadataRow {
  scope: MetadataScope
  schema_name: string
  table_name: string | null
  column_name: string | null
  key: string
  value: unknown
}
/** Every column's metadata of one table, in one statement. */
export const columnMetadata = (db: Db, schema: string, table: string) =>
  read<MetadataRow>(
    db,
    `SELECT ${metadataColumns} FROM platform.item_metadata
      WHERE scope = 'column' AND schema_name = $1 AND table_name = $2 ORDER BY column_name, key`,
    [schema, table]
  )
export const presentations = (db: Db) =>
  read<MetadataRow>(
    db,
    `SELECT ${metadataColumns} FROM platform.item_metadata
      WHERE key = 'display_name' OR (scope = 'table' AND key = 'display_column')`
  )

// ---------------------------------------------------------------------------- presentation

export interface Presentation {
  displayName: string | null
  displayColumn: string | null
}
const noPresentation: Presentation = {
  displayName: null,
  displayColumn: null,
}
export type PresentationIndex = Record<string, Presentation>
const itemKey = (schema: string, table?: string | null, column?: string | null) =>
  [schema, table, column].filter(Boolean).join('.')
const slots = {
  display_name: 'displayName',
  display_column: 'displayColumn',
} as const
export function indexPresentations(rows: readonly MetadataRow[]): PresentationIndex {
  const index: PresentationIndex = {}
  for (const row of rows) {
    const slot = slots[row.key as keyof typeof slots]
    if (!slot) continue
    const key = itemKey(row.schema_name, row.table_name, row.column_name)
    const text = typeof row.value === 'string' ? row.value.trim() : ''
    index[key] = { ...(index[key] ?? noPresentation), [slot]: text || null }
  }
  return index
}
export const presentationOf = (
  index: PresentationIndex,
  schema: string,
  table?: string | null,
  column?: string | null
) => index[itemKey(schema, table, column)] ?? noPresentation

// ----------------------------------------------------------------------------------- views

export type Situation = 'list' | 'row' | 'filter'
/** `readonly` means something in the row form only: shown, never an input. */
const situationModes: Record<Situation, ViewMode[]> = {
  list: ['show', 'hide'],
  row: ['show', 'readonly', 'hide'],
  filter: ['show', 'hide'],
}
export type ColumnViews = Record<Situation, ViewMode> & Record<string, ViewMode | undefined>
export const everyView: ColumnViews = { ...defaultViews }
const modeOf = (value: unknown): ViewMode | null =>
  value === true
    ? 'show'
    : value === false
      ? 'hide'
      : value === 'show' || value === 'hide' || value === 'readonly'
        ? value
        : null
/** The saying as it is kept, read leniently: the three situations, then the owner's own views. */
export function parseViews(value: unknown): ColumnViews {
  const views: ColumnViews = { ...everyView }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return views
  for (const [name, said] of Object.entries(value)) {
    const mode = modeOf(said)
    if (!mode) continue
    const known = situationModes[name as Situation]
    views[name] = known && !known.includes(mode) ? 'show' : mode
  }
  return views
}

// ------------------------------------------------------------------------------- renderers

export interface RendererChoice {
  renderer: string
  options: Record<string, unknown>
}
export type ColumnRenderers = Record<string, RendererChoice | undefined>
function choiceOf(value: unknown): RendererChoice | null {
  const said = typeof value === 'string' ? { renderer: value } : value
  if (!said || typeof said !== 'object' || Array.isArray(said)) return null
  const { renderer, options } = said as { renderer?: unknown; options?: unknown }
  if (typeof renderer !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(renderer.trim()))
    return null
  const given = options && typeof options === 'object' && !Array.isArray(options) ? options : {}
  return { renderer: renderer.trim(), options: given as Record<string, unknown> }
}
export function parseRenderers(value: unknown): ColumnRenderers {
  const renderers: ColumnRenderers = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return renderers
  for (const [situation, said] of Object.entries(value)) {
    const choice = choiceOf(said)
    if (choice) renderers[situation] = choice
  }
  return renderers
}
/** What a table's columns say of themselves, by column. */
export function indexColumns(rows: readonly MetadataRow[]) {
  const index: Record<
    string,
    { label?: string; views?: ColumnViews; renderers?: ColumnRenderers }
  > = {}
  for (const row of rows) {
    if (!row.column_name) continue
    index[row.column_name] ??= {}
    const column = index[row.column_name]!
    if (row.key === viewsKey) column.views = parseViews(row.value)
    else if (row.key === renderersKey) column.renderers = parseRenderers(row.value)
    else if (row.key === 'display_name' && typeof row.value === 'string' && row.value.trim())
      column.label = row.value.trim()
  }
  return index
}
