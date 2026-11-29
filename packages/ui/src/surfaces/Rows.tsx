import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { placeOf } from '../columns/resolve.ts'
import { gridColumns } from '../columns/grid.ts'
import { useGroups } from '../data/groups.ts'
import { useColumns, readable, useRows } from '../data/rows.ts'
import { run } from '../data/run.ts'
import { type Staged, overlay, parse, stage, statements } from '../data/staging.ts'
import { heard, initialView, moved, resized, toWidths } from '../data/view.ts'
import { useListMoves } from '../data/list.ts'
import { Page } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'
import { Expanded } from '../kit/Expanded.tsx'
import { GroupPage } from '../kit/GroupPage.tsx'
import { ListActions } from './ListActions.tsx'
import { ListDialogs } from './ListDialogs.tsx'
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
  const [staged, setStaged] = useState<Staged>(new Map())
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const held = overlay((rows.data?.rows ?? []) as never[], staged) as never[]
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
  // The row opened in place: it is one of the rows the page holds.
  const expandedAt = held.findIndex(
    (row) => String((row as Record<string, unknown>).id ?? '') === (search.expanded ?? '')
  )
  const expanded = expandedAt < 0 ? null : { row: held[expandedAt]!, at: expandedAt }
  const moves = useListMoves({
    rows: (rows.data?.rows ?? []) as never[],
    columns: (columns.data ?? []).flatMap((one) => (one.column ? [one.column] : [])),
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
            groupable={readable(columns.data ?? [])}
            onSave={() => setSaving(true)}
            onChange={say}
            onKind={moves.showKind}
            onExport={() => setExporting(true)}
            onImport={() => setImporting(true)}
            onAdd={() => void navigate({ to: '/$resource/$key', params: { resource, key: 'new' } })}
          />
        }
      >
        <Views
          kind={kind}
          columns={grid}
          rows={held}
          groupBy={view.groupBy ?? undefined}
          groups={groups.data}
          openGroup={grouped ? (open?.key ?? null) : null}
          onGroup={(group) =>
            open?.key === group.key ? moves.closeGroup() : moves.openGroup(group.key)
          }
          getKey={moves.keyOf}
          onOpen={moves.open}
          onEdit={(row, column, typed) => {
            // The change is measured against the row as it was read, and what was typed is
            // what PostgreSQL would take: an empty entry is nothing, not an empty word.
            const was = (rows.data?.rows ?? []).find((one) => one.id === row.id) ?? row
            const said = columns.data?.find((one) => one.name === column)
            setStaged(
              stage(staged, [
                {
                  row: was as never,
                  column,
                  value: said?.column ? parse(said.column, typed) : typed,
                },
              ])
            )
          }}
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
        <Note>
          {grouped
            ? open
              ? `${open.key}: ${total} rows · page ${ofGroup}`
              : `${groups.data?.length ?? 0} groups`
            : `${rows.data ? `${rows.data.total} rows` : 'Reading…'} · page ${page}`}
        </Note>
        {grouped && open ? (
          <GroupPage group={open.key} page={ofGroup} pages={pages} onTurn={moves.turnGroup} />
        ) : null}
        <ListDialogs
          schema={schema}
          table={table}
          relation={resource ?? ''}
          view={view}
          kind={kind}
          columns={(columns.data ?? []).flatMap((one) => (one.column ? [one.column] : []))}
          readable={readable(columns.data ?? [])}
          filter={filter}
          sort={sort}
          saving={saving}
          exporting={exporting}
          importing={importing}
          onClose={(what) => {
            if (what === 'saving') setSaving(false)
            if (what === 'exporting') setExporting(false)
            if (what === 'importing') setImporting(false)
          }}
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
