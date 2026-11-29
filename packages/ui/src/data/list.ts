import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import type { ColumnInfo } from '@platform/core'
import { type ColumnActions, gridColumns } from '../columns/grid.ts'
import type { Column } from '../columns/types.ts'
import { type Row, type Staged, parse, stage } from './staging.ts'
import type { View } from './view.ts'

/**
 * The list's own moves: the row a reader opens, the card they move, the record they step
 * to, and the kind of view they ask for. Each of them is said in the address; a change to
 * a row is staged, and nothing is written until the statement is run.
 */
export function useListMoves(props: {
  /** The rows as they were read, without what is staged over them. */
  rows: Row[]
  columns: ColumnInfo[]
  /** The column the rows are grouped by, if any. */
  groupBy: string | null
  staged: Staged
  setStaged(staged: Staged): void
}) {
  const navigate = useNavigate()
  const { resource } = useParams({ from: '/$resource' })
  const search = useSearch({ from: '/$resource' })
  const keyOf = (row: Record<string, unknown>) => String(row.id ?? '')
  const open = (row: Record<string, unknown>) =>
    void navigate({
      to: '/$resource/$key',
      params: { resource, key: String(row.id ?? '') },
    })
  const move = (row: Record<string, unknown>, to: string) => {
    // A move is an edit of the grouped column, staged as one, under the row's version.
    const column = props.groupBy ?? ''
    const said = props.columns.find((one) => one.name === column)
    const was = props.rows.find((one) => one.id === row.id) ?? row
    props.setStaged(
      stage(props.staged, [{ row: was as never, column, value: said ? parse(said, to) : to }])
    )
  }
  const step = (delta: number) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({
        ...old,
        at: Math.min(Math.max((search.at ?? 0) + delta, 0), Math.max(props.rows.length - 1, 0)),
      }),
      replace: true,
    })
  const expand = (row: Record<string, unknown>) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, expanded: String(row.id ?? '') }),
      replace: true,
    })
  const collapse = () =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, expanded: undefined }),
      replace: true,
    })
  const stepExpanded = (delta: number) => {
    // The reader steps through the rows of the page, and the expanded row follows.
    const at = props.rows.findIndex((one) => one.id === search.expanded)
    const next = props.rows[at + delta]
    if (!next) return
    expand(next)
  }
  const showKind = (kind: string) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, kind }),
      replace: true,
    })
  /** The group is opened: it reads its own pages, and the rest stay closed. */
  const openGroup = (group: string) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({
        ...old,
        group: { key: group, page: 1 },
      }),
      replace: true,
    })
  /** The group is closed again: the heads are all there, and no rows. */
  const closeGroup = () =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, group: undefined }),
      replace: true,
    })
  /** The open group turns to its own page: the page is the group's, not the table's. */
  const turnGroup = (delta: number) => {
    const open = search.group
    if (!open) return
    const page = Math.max((open.page ?? 1) + delta, 1)
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, group: { ...open, page } }),
      replace: true,
    })
  }
  return {
    keyOf,
    open,
    move,
    step,
    expand,
    collapse,
    stepExpanded,
    showKind,
    openGroup,
    closeGroup,
    turnGroup,
  }
}

/**
 * The list's own arrangement, and how it is changed: the columns in view, and the change
 * the reader makes to them. The arrangement is said in the address, and nowhere else.
 */
export function useArrangement(view: View, columns: Column[], actions?: ColumnActions) {
  const navigate = useNavigate()
  const { resource } = useParams({ from: '/$resource' })
  const say = (change: Partial<View>) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, view: { ...view, ...change } }),
      replace: true,
    })
  return {
    say,
    grid: gridColumns(
      columns,
      view.columns.filter((one) => !one.hidden),
      say,
      actions
    ),
  }
}
