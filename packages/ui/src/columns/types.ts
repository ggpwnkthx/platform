import type {
  ColumnInfo,
  ColumnRenderers,
  ColumnViews,
  Kind,
  Operator,
  RelationInfo,
  RelationPath,
} from '@platform/core'
import type { ReactNode } from 'react'

/**
 * A column PostgreSQL holds, met in three situations: a cell in the grid, a value or an
 * input in the row form, a condition in the filters. A column type owns all of it; a
 * renderer may take over the drawing of one situation. Both draw and read — PostgreSQL has
 * already decided who may read a value and who may write it.
 */
export interface Column {
  name: string
  label: string
  /** The column PostgreSQL holds. A virtual column has none: it is a relation read as rows. */
  column: ColumnInfo | null
  kind: Kind
  relation?: RelationInfo
  /** The rows a row is linked to: through a join table, or the rows that point at it. */
  link?: { kind: 'links' | 'children'; path: RelationPath }
  virtual: boolean
  choices: string[] | null
  /** A column every table is made with. */
  system: boolean
  /** A column PostgreSQL writes itself: shown, never offered as an input. */
  computed: boolean
  views: ColumnViews
  renderers: ColumnRenderers
  type: ColumnType
}
export type Situation = 'list' | 'row'
export interface CellProps {
  value: unknown
  column: Column
  situation: Situation
  options: Record<string, unknown>
}
/** An input of the row form or of a condition: a kit field, bound by its value. */
export interface InputProps {
  column: Column
  label: string
  value: unknown
  set(value: unknown): void
  /**
   * The row that holds this one, where the input knows it: a row made there is linked to
   * it, in its own transaction.
   */
  parent?: { id: string; version?: number | string; schema?: string; table?: string }
  /** The condition the input gives a value to, when it is in a filter. */
  op?: Operator
}
export interface EditProps {
  /** The column the cell is of. */
  column: Column
  /** The row the cell is of, as it was read. */
  row: Record<string, unknown>
  /** The value the cell holds now. */
  value: unknown
  /** The value is changed: the change is staged, and nothing is written. */
  set(value: unknown): void
  /** The edit is over. */
  close(): void
}
export interface ColumnType {
  name: string
  label: string
  /** How strongly the type claims a column; the greatest wins, the last added breaks a tie. */
  claims(column: Omit<Column, 'type'>): number
  /** How the value is drawn: in the grid, and in the row. */
  cell(props: CellProps): ReactNode
  numeric?: boolean
  /** How the value is offered: in the row form, and in a filter. */
  input(props: InputProps): ReactNode
  /** How the value is edited in the cell: a type whose value is not a word edits it itself. */
  edit?(props: EditProps): ReactNode
  /** The value a column receives from what the form holds. */
  toColumn?(held: unknown): unknown
  operators: Operator[]
}
