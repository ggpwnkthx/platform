import type { Db } from '../db.ts'
import { columnMetadata, type MetadataRow } from '../metadata.ts'
import { id, InvalidName, lit, raw, stmt } from './kit.ts'
import {
  carried,
  columnDefaultStatement,
  columnTypeStatement,
  renameColumnStatement,
} from './alter.ts'
import { dropNotNullStatement, notNullStatement } from './constraints.ts'
import { metadataRemoval, metadataStatement, renderersKey, viewsKey } from './metadata.ts'

/**
 * Every change to the model is one shape: where the thing is, what the form holds, and the
 * row it was before. A kind says nothing else — its form asks for a draft, and the draft
 * says what PostgreSQL is told.
 */
export interface Where {
  /** The schema the thing is in. */
  schema: string
  /** The table it is of, where it is of one. */
  table?: string
  /** Its own name, where it has one. */
  name?: string
}

/** A column, as a form holds it. */
export interface ColumnDraft {
  name: string
  type: string
  required?: boolean
  unique?: boolean
  indexed?: boolean
  note?: string
  default?: string
  relation?: string | null
  onDelete?: 'restrict' | 'cascade' | 'set_null'
  display_name?: string | null
  views?: Record<string, string>
  renderers?: Record<string, unknown>
}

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
  views: Record<string, string>
  renderers: Record<string, unknown>
  /** What the owner has said of it: the metadata rows. */
  said: MetadataRow[]
}

const said = (text?: string | null) => text?.trim() || null
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** The keys of the metadata a column carries, and what the owner says of each. */
export const displayNameKey = 'display_name'

/**
 * A change to a column that is there: its type and its default, which PostgreSQL holds; what
 * the owner says of it; and last its name, which carries its sayings.
 */
export function columnChange(where: Where, draft: ColumnDraft, row?: ColumnRow): string[] {
  const { schema, table } = where
  if (!table) throw new InvalidName('A column is of a table.')
  const out: string[] = []
  const type = said(draft.type)
  if (!row) {
    // A column that is not there yet: PostgreSQL makes it, and the owner says of it after.
    out.push(
      stmt`ALTER TABLE ${id(schema, table)} ADD COLUMN ${id(draft.name)} ${raw(type ?? 'text')}`
    )
    if (draft.required) out.push(notNullStatement(schema, table, draft.name))
    if (draft.unique)
      out.push(
        stmt`ALTER TABLE ${id(schema, table)} ADD CONSTRAINT ${id(
          `${table}_${draft.name}_key`
        )} UNIQUE (${id(draft.name)})`
      )
    if (draft.indexed) out.push(stmt`CREATE INDEX ON ${id(schema, table)} (${id(draft.name)})`)
    if (draft.note?.trim())
      out.push(
        stmt`COMMENT ON COLUMN ${id(schema, table, draft.name)} IS ${lit(draft.note.trim())}`
      )
    return out
  }
  if (type && type !== row.type_name) out.push(columnTypeStatement(schema, table, row.name, type))
  if (!row.system && said(draft.default) !== said(row.default))
    out.push(columnDefaultStatement(schema, table, row.name, draft.default))
  if (said(draft.note) !== said(row.note))
    out.push(stmt`COMMENT ON COLUMN ${id(schema, table, row.name)} IS ${lit(said(draft.note))}`)
  if (!!draft.required !== row.required)
    out.push((draft.required ? notNullStatement : dropNotNullStatement)(schema, table, row.name))
  // What the owner says of it, by key: a value to write, or null to take the key away.
  const sayings = new Map<string, unknown>()
  const name = said(draft.display_name)
  if (name !== (row.label === row.name ? null : row.label)) sayings.set(displayNameKey, name)
  if (!same(draft.views, row.views)) sayings.set(viewsKey, draft.views ?? {})
  if (!same(draft.renderers, row.renderers)) sayings.set(renderersKey, draft.renderers ?? {})
  // A rename comes before the sayings, which are then written under the new name; the ones
  // not changed move with it.
  const column = said(draft.name) ?? row.name
  if (column !== row.name) {
    out.push(
      ...carried(
        row.said.filter((one) => !sayings.has(one.key)),
        { schema, table, column: row.name },
        { schema, table, column },
        renameColumnStatement(schema, table, row.name, column)
      )
    )
  }
  for (const [key, value] of sayings) {
    if (key === viewsKey)
      out.push(metadataStatement({ scope: 'column', schema, table, column: column }, key, value))
    else if (value === null)
      out.push(metadataRemoval({ scope: 'column', schema, table, column: column }, key))
    else out.push(metadataStatement({ scope: 'column', schema, table, column: column }, key, value))
  }
  return out
}

/** The metadata of a column, as the owner has said of it. */
export async function columnSaid(db: Db, schema: string, table: string) {
  return await columnMetadata(db, schema, table)
}
