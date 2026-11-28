import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { groupCounts } from '@platform/core'
import { placeOf } from '../columns/resolve.ts'
import { useColumns, useRows } from '../data/rows.ts'
import { run } from '../data/run.ts'
import { type Staged, kindOf, overlay, parse, stage, statements } from '../data/staging.ts'
import { heard, initialView, toWidths } from '../data/view.ts'
import { useListMoves } from '../data/list.ts'
import { Button } from '../kit/controls.tsx'
import { Actions, Page } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'
import { Expanded } from '../kit/Expanded.tsx'
import { ListActions } from './ListActions.tsx'
import { SaveLayout } from './SaveLayout.tsx'
import { Statement } from '../kit/Statement.tsx'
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
  const filter = search.filter ?? {}
  const page = search.page ?? 1
  const kind = search.kind ?? 'grid'
  const rows = useRows({ schema, table, filter, sort: view.sort, page, perPage: 25 })
  const [staged, setStaged] = useState<Staged>(new Map())
  const [saving, setSaving] = useState(false)
  const held = overlay((rows.data?.rows ?? []) as never[], staged) as never[]
  const shown = view.columns
    .filter((one) => !one.hidden)
    .flatMap((one) => {
      const column = (columns.data ?? []).find((candidate) => candidate.name === one.name)
      return column ? [{ column, width: one.width }] : []
    })
  const grid = shown.map(({ column, width }) => ({
    key: column.name,
    name: column.label,
    width,
    editable: kindOf(column.column!) === 'editable',
    text: (row: Record<string, unknown>) => String(row[column.name] ?? ''),
    cell: (row: Record<string, unknown>) =>
      column.type.cell({
        value: row[column.name],
        column,
        situation: 'list' as const,
        options: { ...(column.renderers[column.name] ?? {}) },
      }),
  }))
  const say = (change: Partial<typeof view>) =>
    void navigate({
      to: '/$resource',
      params: { resource },
      search: (old: Record<string, unknown>) => ({ ...old, view: { ...view, ...change } }),
      replace: true,
    })
  const counts = useQuery({
    queryKey: ['groups', session.age(), schema, table, view.groupBy],
    queryFn: () =>
      view.groupBy
        ? groupCounts(session.get()!.db, schema, table, view.groupBy)
        : Promise.resolve({}),
    enabled: !!view.groupBy,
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
  return (
    <Page
      title={table}
      actions={
        <ListActions
          view={view}
          kind={kind}
          onSave={() => setSaving(true)}
          onChange={say}
          onKind={moves.showKind}
        />
      }
    >
      <Views
        kind={kind}
        columns={grid}
        rows={held}
        groupBy={view.groupBy ?? undefined}
        counts={counts.data}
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
        onWidths={(widths) => {
          const changed = view.columns.map((one) => ({
            ...one,
            width: widths.get(one.name)?.width ?? one.width,
          }))
          say({ columns: changed })
        }}
        onReorder={(source, target) => {
          const columns = [...view.columns]
          const from = columns.findIndex((one) => one.name === source)
          const to = columns.findIndex((one) => one.name === target)
          if (from < 0 || to < 0) return
          columns.splice(to, 0, ...columns.splice(from, 1))
          say({ columns })
        }}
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
        {rows.data ? `${rows.data.total} rows` : 'Reading…'} · page {page}
      </Note>
      {saving ? (
        <SaveLayout
          relation={resource ?? ''}
          view={view}
          kind={kind}
          onClose={() => setSaving(false)}
        />
      ) : null}
      {changes.length ? (
        <Statement
          sql={changes.map((one) => one.sql)}
          values={changes.map((one) => one.parameters)}
          caption="Runs as you, in one transaction"
        />
      ) : null}
      <Actions>
        {staged.size ? (
          <>
            <Button onClick={() => setStaged(new Map())}>Discard</Button>
            <Button
              kind="primary"
              onClick={() => {
                void run(changes).then(() => {
                  setStaged(new Map())
                  void session.refresh()
                })
              }}
            >
              Run
            </Button>
          </>
        ) : null}
      </Actions>
    </Page>
  )
}
