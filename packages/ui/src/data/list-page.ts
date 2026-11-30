import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import type { ColumnWidths } from 'react-data-grid'
import { useEffect, useState } from 'react'
import type { Filter } from '@platform/core'
import { placeOf } from '../columns/resolve.ts'
import { useColumnActions } from './column-actions.ts'
import { useGuard } from './guard.ts'
import { useArrangement, useListMoves } from './list.ts'
import { useListReads } from './list-reads.ts'
import { useListView } from './list-view.ts'
import { useLinkedRows } from './links.ts'
import { useColumns, readable } from './rows.ts'
import { cellMenu } from './cell-menu.ts'
import { linkChanges, useStaged } from './staged.ts'
import { overlay } from './staging.ts'
import { moved, resized, toWidths } from './view.ts'

/**
 * The page of a list: what the address says it is, what it reads, and what is staged in
 * it. The surface draws it; this holds it.
 */
export function useListPage() {
  const { resource } = useParams({ from: '/$resource' })
  const search = useSearch({ from: '/$resource' })
  const navigate = useNavigate()
  const { schema, table } = placeOf(resource ?? '')
  // The changes that are staged, and the statements that would write them.
  const staged = useStaged(schema, table)
  // The guard: leaving the page with a change staged asks first.
  const guard = useGuard()
  guard.setStaged(staged.staged.size + staged.removed.size)
  const columns = useColumns(resource ?? '')
  // What the address says the list is: the arrangement, the filter, the sort, the page.
  const { view, filter, asked, sort, page, kind, groupBy, open } = useListView(
    search,
    columns.data ?? []
  )
  // The rows of the table, or the rows of the group that is open: a group reads its own
  // pages from PostgreSQL, and the table's own page is its own.
  const grouped = kind === 'grid' && !!groupBy
  const { rows, groups, stacks } = useListReads({
    schema,
    table,
    filter,
    search: asked,
    sort,
    page,
    perPage: 25,
    grouped,
    open,
    groupBy,
  })
  const [dialog, setDialog] = useState<'saving' | 'exporting' | 'importing' | null>(null)
  // The column the reader asks to filter by, and the column they ask to take away.
  const [filterBy, setFilterBy] = useState<string | null>(null)
  const [dropping, setDropping] = useState<string | null>(null)
  // The filter of the rows: the conditions they are read by, in the groups of them.
  const [filtering, setFiltering] = useState(false)
  // The reader asks to filter by a column from its own menu: the filter opens on it.
  useEffect(() => {
    if (!filterBy) return
    setFiltering(true)
  }, [filterBy])

  // The rows of the page, or the cards of the stacks, as the view asks for them.
  const read = kind === 'kanban' ? Object.values(stacks.data ?? {}).flat() : (rows.data?.rows ?? [])
  // The rows of the page, with the links they hold, and the links they are linked to.
  const linked = useLinkedRows({
    schema,
    table,
    columns: columns.data ?? [],
    rows: overlay(read as never[], staged.staged, staged.linked) as never[],
  })
  const held = linked.rows as never[]
  const known = (columns.data ?? []).flatMap((one) => (one.column ? [one.column] : []))
  // What may be done to a column from its own menu, and where the links of a row are
  // written.
  const { actions, linkPaths } = useColumnActions({
    schema,
    table,
    columns: columns.data ?? [],
    onFilter: (name) => setFilterBy(name),
    onAlter: (name) =>
      void navigate({
        to: '/schemas/$schema/$table',
        params: { schema, table },
        search: { column: name },
      }),
    onDrop: (name) => setDropping(name),
  })
  // The statements that would run: the edits, the links, and the taking away of the rows.
  const changes = [...staged.changes, ...linkChanges(linkPaths, linked.current, staged.linked)]
  const { say, grid } = useArrangement(view, columns.data ?? [], actions)
  /** A cell is edited: a link is chosen, or a value is changed. */
  const change = (row: Record<string, unknown>, column: string, typed: unknown) => {
    if (linkPaths[column]) {
      staged.link(String(row.id ?? ''), column, (typed as string[]) ?? [])
      return
    }
    staged.edit(rows.data?.rows ?? [], known, row, column, typed)
  }
  /** A range of cells is pasted: each is a change, staged as any other edit. */
  const paste = (cells: { row: Record<string, unknown>; column: string; text: string }[]) =>
    staged.paste(known, cells)
  /** A cell's own menu: what may be done to the value it holds. */
  const menu = (row: Record<string, unknown>, column: string) =>
    cellMenu({
      row,
      column,
      columns: known,
      staged: staged.staged.get(String(row.id ?? ''))?.values,
      clear: () => change(row, column, null),
      undo: () => staged.undo(String(row.id ?? ''), column),
    })
  /** The conditions of the rows are changed: the address says them, and the rows are read again. */
  const sayFilter = (filter: Filter) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({
        ...old,
        // A filter of no condition is no filter: it leaves the address.
        filter: filter.groups.some((group) => group.conditions.length) ? filter : undefined,
      }),
      replace: true,
    })
  // The row opened in place: it is one of the rows the page holds.
  const expandedAt = held.findIndex(
    (row) => String((row as Record<string, unknown>).id ?? '') === (search.expanded ?? '')
  )
  const expanded = expandedAt < 0 ? null : { row: held[expandedAt]!, at: expandedAt }
  const moves = useListMoves({
    rows: (rows.data?.rows ?? []) as never[],
    columns: known,
    groupBy: view.groupBy ?? null,
    staged: staged.staged,
    setStaged: staged.setStaged,
  })
  const total = rows.data?.total ?? 0
  const ofGroup = open?.page ?? 1
  const pages = Math.max(Math.ceil(total / 25), 1)
  return {
    resource,
    schema,
    table,
    /** Which row of the page a form holds. */
    at: search.at ?? 0,
    kind,
    view,
    filter,
    asked,
    sort,
    page,
    open,
    grouped,
    rows,
    groups,
    stacks,
    held,
    known,
    grid,
    say,
    moves,
    changes,
    error: staged.error,
    guard,
    staged: staged.staged,
    removed: staged.removed,
    chosen: staged.chosen,
    setChosen: staged.setChosen,
    columns: columns.data ?? [],
    readable: readable(columns.data ?? []),
    dialog,
    setDialog,
    filterBy,
    filtering,
    setFiltering,
    sayFilter,
    dropping,
    setDropping,
    change,
    paste,
    menu,
    take: staged.take,
    editTogether: staged.editTogether,
    clear: staged.clear,
    runIt: staged.runIt,
    expanded,
    total,
    ofGroup,
    pages,
    widths: toWidths(view),
    resized: (widths: ColumnWidths) => resized(view, widths).columns,
    moved: (source: string, target: string) => moved(view, source, target).columns,
    navigate,
  }
}
