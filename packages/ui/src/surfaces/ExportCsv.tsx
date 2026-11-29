import { useQuery } from '@tanstack/react-query'
import { type Filter, selectRows } from '@platform/core'
import { columnsOfTable, reachesOf } from '../columns/resolve.ts'
import { csvOf } from '../data/csv.ts'
import { Drawer } from '../kit/dialog.tsx'
import { Download } from '../kit/File.tsx'
import { Note } from '../kit/text.tsx'
import { Block } from '../kit/values.tsx'
import { session } from '../session/session.ts'

/** The most rows a file may hold: past it, the page would be a table of its own. */
const most = 10000

/**
 * The rows in view, saved as a CSV file: what the reader may read, filtered and sorted as
 * they are shown. The file is made here, and the browser saves it.
 */
export function ExportCsv(props: {
  schema: string
  table: string
  /** The columns the file holds, in their order. */
  columns: string[]
  filter: Filter
  sort: string[]
  onClose(): void
}) {
  const { db, catalog, presentations } = session.get()!
  const found = useQuery({
    queryKey: ['csv', session.age(), props.schema, props.table, props.columns, props.filter],
    queryFn: async () => {
      const held = await columnsOfTable(
        db,
        catalog,
        presentations,
        `${props.schema}.${props.table}`
      )
      return await selectRows(db, {
        schema: props.schema,
        table: props.table,
        columns: props.columns,
        filter: props.filter,
        sort: props.sort,
        reaches: reachesOf(catalog, held),
        limit: most,
      })
    },
  })
  const csv = found.data ? csvOf(props.columns, found.data.rows) : ''
  return (
    <Drawer title="The rows as a CSV file" open onClose={props.onClose}>
      {found.data ? (
        <>
          <Note>
            {found.data.total} rows
            {found.data.total > found.data.rows.length
              ? `, of which the first ${found.data.rows.length} are here`
              : ''}
            . The file holds the columns the reader may read.
          </Note>
          <Download name={`${props.table}.csv`} text={csv} mime="text/csv;charset=utf-8" />
          <Block>{csv}</Block>
        </>
      ) : (
        <Note>Reading…</Note>
      )}
    </Drawer>
  )
}
