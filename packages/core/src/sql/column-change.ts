import type { MetadataRow } from '../metadata.ts'
import { type ColumnDraft, columnSql, onDeleteOf, systemColumns, typeName } from './column.ts'
import {
  dropConstraintStatement,
  dropIndexStatement,
  foreignKeyName,
  foreignKeyStatement,
  indexDraftStatement,
  indexName,
  uniqueConstraintStatement,
  uniqueName,
} from './constraints.ts'
import { commentOn, renameOf } from './kinds.ts'
import { id, InvalidName, lit, sql, stmt } from './kit.ts'
import {
  columnViewsStatement,
  metadataRemoval,
  metadataStatement,
  metadataStatements,
  type MetadataTarget,
  renderersKey,
  viewsKey,
} from './metadata.ts'

/** A column, as the catalog and the owner say of it. */
export interface ColumnRow {
  name: string
  label: string
  type_name: string
  required: boolean
  system: boolean
  computed: boolean
  default?: string | null
  note?: string | null
  choices?: string[] | null
  views: Record<string, string | undefined>
  renderers: Record<string, unknown>
  /** What the owner has said of it: the metadata rows. */
  said: MetadataRow[]
  /** Whether a unique key holds it alone. */
  unique?: boolean
  /** Whether an index is made over it. */
  indexed?: boolean
  /** The table it points at, when it is a key. */
  relation?: { schema: string; table: string; column: string; on_delete?: string } | null
  /** Numbered by PostgreSQL, or computed by it: made when the column was made. */
  identity?: string | null
  generated?: string | null
}

const said = (text?: string | null) => text?.trim() || null
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * A column that is made, or a change to one that is there: its type, its default and its
 * rules, which PostgreSQL holds; what the owner says of it; and last its name, which carries
 * its sayings. The default, a generated value and a conversion are the owner's own SQL.
 */
export function columnChange(
  where: { schema: string; table?: string },
  draft: ColumnDraft,
  row?: ColumnRow
): string[] {
  const { schema, table } = where
  if (!table) throw new InvalidName('A column is of a table.')
  const column = said(draft.name) ?? row?.name
  if (!column) throw new InvalidName('Name the column.')
  const target: MetadataTarget = { scope: 'column', schema, table, column }
  const alter = (name: string) => sql`ALTER TABLE ${id(schema, table)} ALTER COLUMN ${id(name)}`
  const type = typeName(said(draft.type) ?? 'text')
  const expression = said(draft.default)
  const relation = said(draft.relation)
  const rule = draft.onDelete ?? 'restrict'
  const out: string[] = []
  if (!row) {
    // A column that is not there yet: PostgreSQL makes it whole — its type, its emptiness,
    // its key, its index and its note — and the owner says of it after.
    out.push(
      stmt`ALTER TABLE ${id(schema, table)} ADD COLUMN ${columnSql({
        ...draft,
        name: column,
        type: said(draft.type) ?? 'text',
        generated: said(draft.generated) ?? undefined,
        choices: draft.choices?.filter(Boolean),
      })}`
    )
    // PostgreSQL makes no index for a foreign key: without one, every row that points at
    // a row is found by a scan of the whole table. A unique column has its index already.
    if (draft.indexed ? !draft.unique : relation)
      out.push(stmt`CREATE INDEX ON ${id(schema, table)} (${id(column)})`)
    if (relation)
      out.push(foreignKeyStatement(schema, table, column, { schema, table: relation }, rule))
    if (said(draft.note))
      out.push(commentOn({ kind: 'column', schema, table, name: column }, draft.note!))
    // A column that appears everywhere says nothing of where it appears.
    if (Object.values(draft.views ?? {}).some((mode) => mode !== 'show'))
      out.push(columnViewsStatement(target, draft.views!))
    if (Object.keys(draft.renderers ?? {}).length)
      out.push(metadataStatement(target, renderersKey, draft.renderers))
    if (expression) out.push(stmt`${alter(column)} SET DEFAULT ${sql.raw(expression)}`)
    if (said(draft.display_name))
      out.push(metadataStatement(target, 'display_name', said(draft.display_name)))
    return out
  }
  const fixed = (what: string) => {
    if (systemColumns.includes(row.name))
      throw new InvalidName(`${row.name} is made with every table, and keeps its ${what}.`)
  }
  // The type: PostgreSQL converts each value as an assignment would.
  if (said(draft.type) && type !== row.type_name) {
    fixed('type')
    out.push(stmt`${alter(row.name)} TYPE ${sql.raw(type)}`)
  }
  if (!row.system && expression !== said(row.default))
    out.push(
      expression
        ? stmt`${alter(row.name)} SET DEFAULT ${sql.raw(expression)}`
        : stmt`${alter(row.name)} DROP DEFAULT`
    )
  if (said(draft.note) !== said(row.note))
    out.push(commentOn({ kind: 'column', schema, table, name: row.name }, draft.note ?? ''))
  if (!!draft.required !== row.required)
    out.push(stmt`${alter(row.name)} ${sql.raw(draft.required ? 'SET' : 'DROP')} NOT NULL`)
  // A key of its own: held by one column, or by none.
  if (!!draft.unique !== !!row.unique)
    out.push(
      draft.unique
        ? uniqueConstraintStatement(schema, table, [row.name])
        : dropConstraintStatement(schema, table, uniqueName(table, [row.name]))
    )
  // An index over it: the way to the rows that hold it.
  if (!!draft.indexed !== !!row.indexed)
    out.push(
      draft.indexed
        ? indexDraftStatement(schema, table, { columns: [row.name] })
        : dropIndexStatement(schema, indexName(table, [row.name]))
    )
  // The row it points at: the key is taken away and given again when it changes.
  const held = row.relation?.table ?? null
  if (relation !== held || (relation && onDeleteOf(row.relation?.on_delete) !== rule)) {
    if (held) out.push(dropConstraintStatement(schema, table, foreignKeyName(table, row.name)))
    if (relation)
      out.push(foreignKeyStatement(schema, table, row.name, { schema, table: relation }, rule))
  }
  // What the owner says of it, by key: a value to write, or null to take the key away.
  const sayings = new Map<string, unknown>()
  const name = said(draft.display_name)
  if (name !== (row.label === row.name ? null : row.label)) sayings.set('display_name', name)
  if (!same(draft.views, row.views)) sayings.set(viewsKey, draft.views ?? {})
  if (!same(draft.renderers, row.renderers)) sayings.set(renderersKey, draft.renderers ?? {})
  // A rename comes before the sayings, which are then written under the new name; the ones
  // not changed move with it. Row security lets the owner of an item write its rows, and an
  // item that is gone or not made yet is owned by nobody: so the rows are taken away under
  // the old name, before the rename, and written again under the new one after it.
  if (column !== row.name) {
    fixed('name')
    if (systemColumns.includes(column))
      throw new InvalidName(`${column} is a name every table holds already.`)
    const moved = row.said.filter((one) => !sayings.has(one.key))
    if (moved.length)
      out.push(
        stmt`DELETE FROM platform.item_metadata WHERE schema_name = ${lit(schema)} AND table_name = ${lit(table)} AND scope = 'column' AND column_name = ${lit(row.name)}`
      )
    out.push(renameOf({ kind: 'column', schema, table, name: row.name }, column))
    if (moved.length)
      out.push(
        metadataStatements(
          target,
          moved.map((one) => [one.key, one.value])
        )
      )
  }
  for (const [key, value] of sayings)
    out.push(value === null ? metadataRemoval(target, key) : metadataStatement(target, key, value))
  return out
}
