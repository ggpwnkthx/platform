import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { placeOf } from '../columns/resolve.ts'
import { gridColumns } from '../columns/grid.ts'
import { useGroups } from '../data/groups.ts'
import { useStacks } from '../data/stacks.ts'
import { useColumns, readable, useRows } from '../data/rows.ts'
import { run } from '../data/run.ts'
import { type Staged, overlay, parse, stage, statements } from '../data/staging.ts'
import { heard, initialView, moved, resized, toWidths } from '../data/view.ts'
import { useListMoves } from '../data/list.ts'
import { Page } from '../kit/Page.tsx'
import { Expanded } from '../kit/Expanded.tsx'
import { ListActions } from './ListActions.tsx'
import { ListDialogs } from './ListDialogs.tsx'
import { ListNote } from './ListNote.tsx'
import { StagedChanges } from './StagedChanges.tsx'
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
  const columns = useColumns(resource ?? '')
  const view = useMemo(
    () =>
      heard(search.view) ??
      initialView((columns.data ?? []).flatMap((column) => (column.column ? [column.column] : []))),
    [search.view, columns.data]
  )
  const filter = { ...view.filter, ...search.filter }
  // The sort of the address is the reader's own: it is said beside the arrangement.
  const sort = search.sort ? [search.sort] : view.sort
  const page = search.page ?? 1
  const kind = search.kind ?? 'grid'
  const groupBy = view.groupBy ?? null
  const open = search.group ?? null
  // The rows of the table, or the rows of the group that is open: a group reads its own
  // pages from PostgreSQL, and the table's own page is its own.
  const grouped = kind === 'grid' && !!groupBy
  const rows = useRows({
    schema,
    table,
    filter,
    sort,
    page: grouped && open ? (open.page ?? 1) : page,
    perPage: 25,
    group: grouped && open ? { column: groupBy!, key: open.key } : undefined,
    enabled: !grouped || !!open,
  })
  const groups = useGroups({ schema, table, column: groupBy, filter })
  // A kanban's stacks read their own rows: a stack holds the rows of its group.
  const stacks = useStacks({
    schema,
    table,
    column: groupBy,
    groups: groups.data ?? [],
    filter,
    sort,
    perPage: 25,
  })
  const [staged, setStaged] = useState<Staged>(new Map())
  const [dialog, setDialog] = useState<'saving' | 'exporting' | 'importing' | null>(null)
  // The rows of the page, or the cards of the stacks, as the view asks for them.
  const read = kind === 'kanban' ? Object.values(stacks.data ?? {}).flat() : (rows.data?.rows ?? [])
  const held = overlay(read as never[], staged) as never[]
  const known = (columns.data ?? []).flatMap((one) => (one.column ? [one.column] : []))
  const may = readable(columns.data ?? [])
  const grid = gridColumns(
    columns.data ?? [],
    view.columns.filter((one) => !one.hidden)
  )
  const say = (change: Partial<typeof view>) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, view: { ...view, ...change } }),
      replace: true,
    })
  const changes = statements(schema, table, staged)
  // A cell is edited: the change is measured against the row as it was read, and what was
  // typed is what PostgreSQL would take: an empty entry is nothing, not an empty word.
  const edit = (row: Record<string, unknown>, column: string, typed: unknown) => {
    const was = (rows.data?.rows ?? []).find((one) => one.id === row.id) ?? row
    const said = columns.data?.find((one) => one.name === column)
    setStaged(
      stage(staged, [
        { row: was as never, column, value: said?.column ? parse(said.column, typed) : typed },
      ])
    )
  }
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
            view={view}
            kind={kind}
            groupable={may}
            onSave={() => setDialog('saving')}
            onChange={say}
            onKind={moves.showKind}
            onExport={() => setDialog('exporting')}
            onImport={() => setDialog('importing')}
            onAdd={() => void navigate({ to: '/$resource/$key', params: { resource, key: 'new' } })}
          />
        }
      >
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
          onEdit={edit}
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
          groups={groups.data?.length ?? 0}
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
          readable={may}
          filter={filter}
          sort={sort}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onRan={() => void session.refresh()}
        />
        <StagedChanges
          changes={changes}
          onDiscard={() => setStaged(new Map())}
          onRun={() => {
            void run(changes).then(() => {
              setStaged(new Map())
              void session.refresh()
            })
          }}
        />
      </Page>
    </WithRelated>
  )
}
