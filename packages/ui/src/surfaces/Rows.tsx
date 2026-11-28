import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { placeOf } from '../columns/resolve.ts'
import { useColumns, useRows } from '../data/rows.ts'
import { run } from '../data/run.ts'
import { type Staged, kindOf, overlay, stage, statements } from '../data/staging.ts'
import { heard, initialView, said, toWidths } from '../data/view.ts'
import { Button } from '../kit/controls.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Menu } from '../kit/menu.tsx'
import { Actions, Page } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'
import { Statement } from '../kit/Statement.tsx'
import { session } from '../session/session.ts'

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
  const filter = search.filter ? JSON.parse(search.filter) : {}
  const page = search.page ?? 1
  const rows = useRows({ schema, table, filter, sort: view.sort, page, perPage: 25 })
  const [staged, setStaged] = useState<Staged>(new Map())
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
      search: (old: Record<string, unknown>) => ({ ...old, view: said({ ...view, ...change }) }),
      replace: true,
    })
  const changes = statements(schema, table, staged)
  const hidden = view.columns.filter((one) => one.hidden).length
  return (
    <Page
      title={table}
      actions={
        <Menu
          label={`Columns ${view.columns.length - hidden}/${view.columns.length}`}
          items={view.columns.map((one) => ({
            said: one.hidden ? `Show ${one.name}` : `Hide ${one.name}`,
            onClick: () =>
              say({
                columns: view.columns.map((column) =>
                  column.name === one.name ? { ...column, hidden: !column.hidden } : column
                ),
              }),
          }))}
        />
      }
    >
      <Grid
        columns={grid}
        rows={held}
        getKey={(row) => String((row as Record<string, unknown>).id ?? '')}
        onOpen={(row) =>
          void navigate({
            to: '/$resource/$key',
            params: { resource, key: String((row as Record<string, unknown>).id ?? '') },
          })
        }
        onEdit={(row, column, value) =>
          setStaged(
            stage(staged, [
              {
                row: row as never,
                column,
                value,
              },
            ])
          )
        }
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
      />
      <Note>
        {rows.data ? `${rows.data.total} rows` : 'Reading…'} · page {page}
      </Note>
      {changes.length ? (
        <Statement sql={changes} caption="Runs as you, in one transaction" />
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
