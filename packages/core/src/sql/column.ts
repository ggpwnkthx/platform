import { id, InvalidName, list, lit, objectName, sql } from './kit.ts'

/**
 * The column a column is: its type, its emptiness, its uniqueness and its checks. The
 * rules PostgreSQL holds it by are part of the column itself, not a statement beside it.
 */

export const systemColumns = [
  'id',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
  'version',
]
export const columnTypes = {
  text: 'text',
  integer: 'integer',
  bigint: 'bigint',
  decimal: 'numeric',
  float: 'double precision',
  boolean: 'boolean',
  uuid: 'uuid',
  date: 'date',
  time: 'time',
  timestamp: 'timestamptz',
  json: 'jsonb',
  interval: 'interval',
  inet: 'inet',
  text_list: 'text[]',
  search: 'tsvector',
} as const
export const onDeleteActions = { restrict: 'RESTRICT', cascade: 'CASCADE', set_null: 'SET NULL' }
export type OnDelete = keyof typeof onDeleteActions
/**
 * The letter the catalog keeps a delete rule by, as the platform's own word: `c` is a
 * cascade, `n` sets the key to null, and everything else refuses.
 */
export const onDeleteOf = (letter?: string | null): OnDelete =>
  letter === 'c' ? 'cascade' : letter === 'n' ? 'set_null' : 'restrict'

/** The type as PostgreSQL writes it, whether the form says its own name or PostgreSQL's. */
export const typeName = (type: string) =>
  type in columnTypes ? columnTypes[type as keyof typeof columnTypes] : type
/** The platform's own name for a type PostgreSQL has written out. */
export const typeNameOf = (name: string) =>
  Object.entries(columnTypes).find(([, pg]) => pg === name)?.[0] ?? name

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
  onDelete?: OnDelete
  /** Numbered by PostgreSQL, one more for each row. */
  identity?: boolean
  /** Computed by PostgreSQL from the row's other columns, in SQL. */
  generated?: string
  /** The values a check holds the column to. */
  choices?: string[]
  /** The least a number may be, and the greatest. */
  min?: number
  max?: number
  /** The longest a text may be. */
  maxLength?: number
  display_name?: string | null
  views?: Record<string, string>
  renderers?: Record<string, unknown>
}

/**
 * A new column, as ADD COLUMN writes it. Its type is one of the platform's own, or any type
 * the database holds, named with its schema.
 */
export function columnSql(column: ColumnDraft) {
  if (systemColumns.includes(column.name))
    throw new InvalidName(`${column.name} is made with every table`)
  const name = id(objectName(column.name, 'column'))
  const type = column.type.split('.').map((part) => part.trim())
  if (type.length > 2 || type.some((part) => !part))
    throw new InvalidName(`${column.type} is not a type name`)
  const number = (value: number) => {
    if (!Number.isFinite(value)) throw new InvalidName(`${column.name}: not a number`)
    return sql.raw(String(value))
  }
  const parts = [name, column.type in columnTypes ? sql.raw(typeName(column.type)) : id(...type)]
  if (column.generated) parts.push(sql`GENERATED ALWAYS AS (${sql.raw(column.generated)}) STORED`)
  else if (column.identity) {
    if (!['integer', 'bigint'].includes(column.type))
      throw new InvalidName(`${column.name}: only a whole number is numbered by PostgreSQL`)
    parts.push(sql.raw('GENERATED ALWAYS AS IDENTITY'))
  }
  if (column.required) parts.push(sql.raw('NOT NULL'))
  if (column.unique) parts.push(sql.raw('UNIQUE'))
  if (column.maxLength !== undefined)
    parts.push(sql`CHECK (char_length(${name}) <= ${number(column.maxLength)})`)
  if (column.choices?.length)
    parts.push(sql`CHECK (${name} IN (${list(column.choices.map((choice) => lit(choice)))}))`)
  if (column.min !== undefined) parts.push(sql`CHECK (${name} >= ${number(column.min)})`)
  if (column.max !== undefined) parts.push(sql`CHECK (${name} <= ${number(column.max)})`)
  return list(parts, ' ')
}
