import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { maintenanceStatement, maintenanceWords, type TableStatsInfo } from '@platform/core'
import { minute } from '../columns/values.ts'
import { inputOf } from '../definitions/fields.tsx'
import { Change } from '../kit/Change.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Note } from '../kit/text.tsx'
import { session } from '../session/session.ts'

/**
 * The tables by size: how large each table the reader may reach is, how many rows
 * PostgreSQL counts in it, and when it was last kept.
 */
export function DatabaseTables() {
  const { db } = session.get()!
  const rows = useQuery({
    queryKey: ['table-stats', session.age()],
    queryFn: async () =>
      (
        await db.query<TableStatsInfo>(
          'SELECT * FROM platform.catalog_table_stats ORDER BY bytes DESC, 1, 2'
        )
      ).rows,
  })
  const [keeping, setKeeping] = useState<TableStatsInfo | null>(null)
  return (
    <>
      <Note>
        How large each table you may reach is, the rows PostgreSQL counts in it, and its upkeep.
        VACUUM reclaims the space of deleted rows; ANALYZE reads its statistics again; REINDEX
        rebuilds its indexes.
      </Note>
      <Grid
        columns={[
          {
            key: 'name',
            name: 'Table',
            cell: (row: TableStatsInfo) => `${row.schema}.${row.name}`,
          },
          { key: 'size', name: 'Size', cell: (row: TableStatsInfo) => row.size },
          {
            key: 'live_rows',
            name: 'Rows',
            cell: (row: TableStatsInfo) => `${row.live_rows} (${row.dead_rows} dead)`,
          },
          {
            key: 'vacuumed',
            name: 'Vacuumed',
            cell: (row: TableStatsInfo) => minute(row.vacuumed) || 'never',
          },
          {
            key: 'analyzed',
            name: 'Analyzed',
            cell: (row: TableStatsInfo) => minute(row.analyzed) || 'never',
          },
        ]}
        rows={rows.data ?? []}
        getKey={(row) => `${row.schema}.${row.name}`}
        onOpen={(row) => setKeeping(row)}
      />
      {keeping ? (
        <Change
          title="The upkeep of the table"
          open
          onClose={() => setKeeping(null)}
          fields={[
            {
              name: 'work',
              label: 'Upkeep',
              kind: 'choice',
              choices: maintenanceWords.map((one) => [one, one] as const),
            },
          ]}
          defaults={{ work: 'ANALYZE' }}
          input={inputOf}
          atomic={false}
          statements={(form) => [
            maintenanceStatement(
              String(form.work ?? 'ANALYZE') as (typeof maintenanceWords)[number],
              keeping.schema,
              keeping.name
            ),
          ]}
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </>
  )
}
