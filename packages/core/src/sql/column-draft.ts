import type { MetadataRow } from '../metadata.ts'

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
  /** The least a number may be, and the greatest. */
  min?: number
  max?: number
  /** The longest a text may be. */
  maxLength?: number
  /** Numbered by PostgreSQL, or computed by it: made when the column was made. */
  identity?: string | null
  generated?: string | null
}
