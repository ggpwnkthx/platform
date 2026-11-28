import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { placeOf } from '../columns/resolve.ts'
import { useColumns, useRows } from '../data/rows.ts'
import { Grid } from '../kit/Grid.tsx'
import { Page } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'

/**
 * The rows of any table: what the catalog says it holds, in the order the table keeps them,
 * and the pages of them the address asks for. There is no page of rows of its own: every
 * table is read the same way.
 */
export function Rows() {
  const { resource } = useParams({ from: '/$resource' })
  const search = useSearch({ from: '/$resource' })
  const { schema, table } = placeOf(resource ?? '')
  const columns = useColumns(resource ?? '')
  const visible = (columns.data ?? []).filter((column) => column.views.list !== 'hide')
  const filter = search.filter ? JSON.parse(search.filter) : {}
  const sort = search.sort ? [search.sort] : []
  const page = search.page ?? 1
  const rows = useRows({ schema, table, filter, sort, page, perPage: 25 })
  const navigate = useNavigate()
  const grid = visible.map((column) => ({
    key: column.name,
    name: column.label,
    cell: (row: Record<string, unknown>) =>
      column.type.cell({
        value: row[column.name],
        column,
        situation: 'list',
        options: { ...(column.renderers[column.name] ?? {}) },
      }),
  }))
  return (
    <Page title={table}>
      <Grid
        columns={grid}
        rows={rows.data?.rows ?? []}
        getKey={(row) => String(row.id ?? '')}
        onOpen={(row) =>
          void navigate({ to: '/$resource/$key', params: { resource, key: String(row.id ?? '') } })
        }
      />
      <Note>
        {rows.data ? `${rows.data.total} rows` : 'Reading…'} · page {page}
      </Note>
    </Page>
  )
}
