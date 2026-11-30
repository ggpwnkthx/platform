import { type Filter, systemColumns } from '@platform/core'
import type { ColumnWidths, SortColumn } from 'react-data-grid'

/**
 * What a reader arranged, as one value: the columns, in their order and width, the ones
 * they hid, the sort, the filter and what they grouped by. It is said in the address, so
 * it is theirs and it is nowhere else.
 */
export interface View {
  columns: { name: string; width: number; hidden: boolean; pinned?: boolean }[]
  /** Column names; a leading `-` sorts descending (the core's own form). */
  sort: string[]
  filter: Filter
  /** The column the rows are grouped by, if they are. */
  groupBy: string | null
  /** The row's height, in the design's own measure. */
  rowHeight: number
}

const widthOf = (column: { type: string }) =>
  /^(text|character|json)/.test(column.type) ? 240 : 150
const own = (column: { name: string }) => Number(systemColumns.includes(column.name))

/**
 * The table's own columns first, the platform's stamps after them. The columns of the
 * links are among them: the rows a row is linked to are a column of the grid.
 */
export const initialView = (columns: { name: string; type: string }[], rowHeight = 40): View => ({
  columns: columns
    .toSorted((a, b) => own(a) - own(b))
    .map((column) => ({ name: column.name, width: widthOf(column), hidden: false, pinned: false })),
  sort: [],
  filter: { groups: [] },
  groupBy: null,
  rowHeight,
})

const column = (view: View, name: string, change: Partial<View['columns'][number]>): View => ({
  ...view,
  columns: view.columns.map((one) => (one.name === name ? { ...one, ...change } : one)),
})

/** The column is hidden, or shown again. */
export const toggled = (view: View, name: string) =>
  column(view, name, { hidden: !view.columns.find((one) => one.name === name)?.hidden })

/** The column is moved: it takes the other's place. */
export function moved(view: View, source: string, target: string): View {
  const columns = [...view.columns]
  const from = columns.findIndex((one) => one.name === source)
  const to = columns.findIndex((one) => one.name === target)
  if (from < 0 || to < 0) return view
  columns.splice(to, 0, ...columns.splice(from, 1))
  return { ...view, columns }
}

/** The grid's own shapes, to and from the view's. */
export const toSortColumns = (sort: string[]): SortColumn[] =>
  sort.map((one) => ({
    columnKey: one.replace(/^-/, ''),
    direction: one.startsWith('-') ? 'DESC' : 'ASC',
  }))
export const fromSortColumns = (sort: readonly SortColumn[]) =>
  sort.map((one) => (one.direction === 'DESC' ? `-${one.columnKey}` : one.columnKey))
export const toWidths = (view: View): ColumnWidths =>
  new Map(view.columns.map((one) => [one.name, { type: 'resized' as const, width: one.width }]))

/** The view after the reader has dragged a column's edge. */
export function resized(view: View, widths: ColumnWidths): View {
  const changed = view.columns.some(
    (one) => (widths.get(one.name)?.width ?? one.width) !== one.width
  )
  if (!changed) return view
  return {
    ...view,
    columns: view.columns.map((one) => ({
      ...one,
      width: widths.get(one.name)?.width ?? one.width,
    })),
  }
}

/**
 * The view as the address holds it: a value, not a text. The router says it in JSON, and
 * reads it back the same way.
 */
export const heard = (view: unknown): View | null => {
  if (!view || typeof view !== 'object') return null
  const one = view as View
  if (!Array.isArray(one.columns)) return null
  return one
}
