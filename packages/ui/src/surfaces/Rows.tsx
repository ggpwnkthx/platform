import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { placeOf } from '../columns/resolve.ts'
import { useListings } from '../data/listings.ts'
import { useColumns, readable, useRows } from '../data/rows.ts'
import { useLinkedRows } from '../data/links.ts'
import { overlay } from '../data/staging.ts'
import { useStaged } from '../data/staged.ts'
import { useGuard } from '../data/guard.ts'
import { Refusal } from '../kit/said.tsx'
import { moved, resized, toWidths } from '../data/view.ts'
import { useListView } from '../data/list-view.ts'
import { useArrangement, useListMoves } from '../data/list.ts'
import { Page } from '../kit/Page.tsx'
import { Expanded } from '../kit/Expanded.tsx'
import { Selection } from './Selection.tsx'
import { ListActions } from './ListActions.tsx'
import { ListDialogs } from './ListDialogs.tsx'
import { ListNote } from './ListNote.tsx'
import { ListTools } from './ListTools.tsx'
import { StagedChanges } from './StagedChanges.tsx'
import { UnsavedChanges } from './UnsavedChanges.tsx'
import { WithRelated } from './WithRelated.tsx'
import { session } from '../session/session.ts'
import { Views } from './Views.tsx'

/**
 * The rows of any table: what the catalog says it holds, in the order the reader arranged,
 * and the pages of them the address asks for. A cell that is edited is staged, and the
 * statement that would write it is shown before anything runs.
 */
export function Rows() {
  const { resource } = useParams({ from: '/$resource' })
  const search = useSearch({ from: '/$resource' })
  const navigate = useNavigate()
  const { schema, table } = placeOf(resource ?? '')
  // The changes that are staged, and the statements that would write them.
  const { staged, setStaged, removed, chosen, setChosen, changes, runIt, edit, take, clear, error } =
    useStaged(schema, table)
  // The guard: leaving the page with a change staged asks first.
  const guard = useGuard()
  guard.setStaged(staged.size + removed.size)
  const columns = useColumns(resource ?? '')
  // What the address says the list is: the arrangement, the filter, the sort, the page.
  const { view, filter, asked, sort, page, kind, groupBy, open } = useListView(
    search,
    columns.data ?? []
  )
  // The rows of the table, or the rows of the group that is open: a group reads its own
  // pages from PostgreSQL, and the table's own page is its own.
  const grouped = kind === 'grid' && !!groupBy
  const rows = useRows({
    schema,
    table,
    filter,
    search: asked,
    sort,
    page: grouped && open ? (open.page ?? 1) : page,
    perPage: 25,
    group: grouped && open ? { column: groupBy!, key: open.key } : undefined,
    enabled: !grouped || !!open,
  })
  // The groups of the table, and the rows of each stack of them.
  const { groups, stacks } = useListings({
    schema,
    table,
    column: groupBy,
    filter,
    search: asked,
    sort,
  })
  const [dialog, setDialog] = useState<'saving' | 'exporting' | 'importing' | null>(null)

  // The rows of the page, or the cards of the stacks, as the view asks for them.
  const read = kind === 'kanban' ? Object.values(stacks.data ?? {}).flat() : (rows.data?.rows ?? [])
  const held = useLinkedRows({
    schema,
    table,
    columns: columns.data ?? [],
    rows: overlay(read as never[], staged) as never[],
  }) as never[]

  const known = (columns.data ?? []).flatMap((one) => (one.column ? [one.column] : []))
  const { say, grid } = useArrangement(view, columns.data ?? [])
  // The row opened in place: it is one of the rows the page holds.
  const expandedAt = held.findIndex(
    (row) => String((row as Record<string, unknown>).id ?? '') === (search.expanded ?? '')
  )
  const expanded = expandedAt < 0 ? null : { row: held[expandedAt]!, at: expandedAt }

  const moves = useListMoves({
    rows: (rows.data?.rows ?? []) as never[],
    columns: known,
    groupBy: view.groupBy ?? null,
    staged,
    setStaged,
  })
  const total = rows.data?.total ?? 0
  const ofGroup = open?.page ?? 1
  const pages = Math.max(Math.ceil(total / 25), 1)

  return (
    <WithRelated>
      <Page
        title={table}
        actions={
          <ListActions
            kind={kind}
            onSave={() => setDialog('saving')}
            onChange={say}
            onKind={moves.showKind}
            onExport={() => setDialog('exporting')}
            onImport={() => setDialog('importing')}
            onAdd={() => void navigate({ to: '/$resource/$key', params: { resource, key: 'new' } })}
          />
        }
        tools={
          <ListTools
            view={view}
            columns={columns.data ?? []}
            filter={filter}
            search={asked}
            onChange={say}
          />
        }
      >
        {chosen.size ? (
          <Selection
            count={chosen.size}
            onTake={() => take(rows.data?.rows ?? [])}
            onClear={() => setChosen(new Set())}
          />
        ) : null}
        <Views
          kind={kind}
          columns={grid}
          rows={held}
          groups={groups.data}
          stacks={stacks.data}
          openGroup={grouped ? (open?.key ?? null) : null}
          onGroup={(group) =>
            open?.key === group.key ? moves.closeGroup() : moves.openGroup(group.key)
          }
          getKey={moves.keyOf}
          onOpen={moves.open}
          onEdit={(row, column, typed) => edit(rows.data?.rows ?? [], known, row, column, typed)}
          selected={chosen}
          onSelect={setChosen}
          widths={toWidths(view)}
          onWidths={(widths) => say({ columns: resized(view, widths).columns })}
          onReorder={(source, target) => say({ columns: moved(view, source, target).columns })}
          at={search.at ?? 0}
          onStep={moves.step}
          onMove={moves.move}
          onExpand={moves.expand}
        />
        {expanded ? (
          <Expanded
            columns={grid}
            row={expanded.row}
            at={expanded.at}
            total={held.length}
            onStep={moves.stepExpanded}
            onClose={moves.collapse}
          />
        ) : null}
        <ListNote
          total={grouped ? (open ? total : null) : (rows.data?.total ?? null)}
          page={page}
          group={grouped && open ? { key: open.key, page: ofGroup } : null}
          pages={pages}
          onTurn={moves.turnGroup}
        />
        <ListDialogs
          schema={schema}
          table={table}
          relation={resource ?? ''}
          view={view}
          kind={kind}
          columns={known}
          readable={readable(columns.data ?? [])}
          filter={filter}
          sort={sort}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onRan={() => void session.refresh()}
        />
        {error ? <Refusal error={error} /> : null}
        <StagedChanges changes={changes} onDiscard={clear} onRun={runIt} />
        <UnsavedChanges
          staged={staged.size + removed.size}
          said="changes"
          blocker={guard.blocker}
        />
      </Page>
    </WithRelated>
  )
}
