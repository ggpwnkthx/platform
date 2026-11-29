import { id, InvalidName, lit, stmt } from './kit.ts'
import {
  carried,
  columnDefaultStatement,
  columnTypeStatement,
  renameColumnStatement,
} from './alter.ts'
import {
  dropConstraintStatement,
  dropIndexStatement,
  dropNotNullStatement,
  foreignKeyName,
  foreignKeyStatement,
  indexDraftStatement,
  indexName,
  notNullStatement,
  uniqueConstraintStatement,
  uniqueName,
} from './constraints.ts'
import { columnStatements, type ColumnSpec } from './columns.ts'
import { onDeleteOf, storageType, typeName } from './column.ts'
import type { ColumnDraft, ColumnRow } from './column-draft.ts'
import {
  columnTarget,
  metadataRemoval,
  metadataStatement,
  renderersKey,
  viewsKey,
} from './metadata.ts'
import type { Where } from './changes.ts'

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
    // A column that is not there yet: PostgreSQL makes it whole — its type, its emptiness,
    // its key, its index and its note — and the owner says of it after.
    const name = said(draft.name)
    if (!name) throw new InvalidName('Name the column.')
    // A column that appears everywhere says nothing of where it appears.
    const views = draft.views ?? {}
    const saidViews = Object.entries(views).filter(([, mode]) => mode !== 'show')
    const spec: ColumnSpec = {
      name,
      type: type ?? 'text',
      required: draft.required,
      unique: draft.unique,
      indexed: draft.indexed,
      note: draft.note,
      relation: said(draft.relation) ?? undefined,
      onDelete: draft.onDelete,
      identity: draft.identity,
      generated: said(draft.generated) ?? undefined,
      choices: draft.choices?.filter(Boolean),
      min: draft.min,
      max: draft.max,
      maxLength: draft.maxLength,
      views: saidViews.length ? views : undefined,
      renderers: draft.renderers,
    }
    out.push(...columnStatements(schema, table, spec))
    // The default is the owner's own SQL, written as it is.
    const expression = said(draft.default)
    if (expression) out.push(columnDefaultStatement(schema, table, name, expression))
    const spoken = said(draft.display_name)
    if (spoken)
      out.push(metadataStatement(columnTarget(schema, table, name), displayNameKey, spoken))
    return out
  }
  // The type: PostgreSQL converts each value as an assignment would.
  if (type && typeName(storageType(type)) !== row.type_name)
    out.push(columnTypeStatement(schema, table, row.name, typeName(storageType(type))))
  if (!row.system && said(draft.default) !== said(row.default))
    out.push(columnDefaultStatement(schema, table, row.name, said(draft.default)))
  if (said(draft.note) !== said(row.note))
    out.push(stmt`COMMENT ON COLUMN ${id(schema, table, row.name)} IS ${lit(said(draft.note))}`)
  if (!!draft.required !== row.required)
    out.push((draft.required ? notNullStatement : dropNotNullStatement)(schema, table, row.name))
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
  const wanted = said(draft.relation) ?? null
  const held = row.relation?.table ?? null
  const rule = draft.onDelete ?? 'restrict'
  if (wanted !== held || (wanted && row.relation && onDeleteOf(row.relation.on_delete) !== rule)) {
    if (held) out.push(dropConstraintStatement(schema, table, foreignKeyName(table, row.name)))
    if (wanted)
      out.push(foreignKeyStatement(schema, table, row.name, { schema, table: wanted }, rule))
  }
  // What PostgreSQL made of the column itself is made when it is made.
  if (!!draft.identity !== !!row.identity)
    throw new InvalidName('A column’s identity is made when the column is made.')
  if (said(draft.generated) !== said(row.generated))
    throw new InvalidName('A column’s generated values are made when the column is made.')
  // The checks on it are made with it.
  if (
    (draft.choices?.filter(Boolean).length ?? 0) !== (row.choices?.length ?? 0) ||
    draft.min !== row.min ||
    draft.max !== row.max ||
    draft.maxLength !== row.maxLength
  )
    throw new InvalidName('A column’s checks are made when the column is made.')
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
