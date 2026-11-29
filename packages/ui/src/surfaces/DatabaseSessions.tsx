import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { endSessionStatement, type SessionInfo } from '@platform/core'
import { minute } from '../columns/values.ts'
import { inputOf } from '../definitions/fields.tsx'
import { Change } from '../kit/Change.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Mono } from '../kit/marks.tsx'
import { Note } from '../kit/text.tsx'
import { session } from '../session/session.ts'

/**
 * The sessions on the database: who is connected now, and what each is running. What
 * another role runs is shown to that role and to members of pg_read_all_stats alone.
 */
export function DatabaseSessions() {
  const { db } = session.get()!
  const rows = useQuery({
    queryKey: ['sessions', session.age()],
    queryFn: async () =>
      (await db.query<SessionInfo>('SELECT * FROM platform.catalog_sessions ORDER BY since')).rows,
  })
  const [asking, setAsking] = useState<number | null>(null)
  return (
    <>
      <Note>
        Who is connected to the database now, and what each is running. What another role runs is
        shown to that role and to members of pg_read_all_stats alone.
      </Note>
      <Grid
        columns={[
          { key: 'pid', name: 'Session', cell: (row: SessionInfo) => row.pid },
          { key: 'role', name: 'Role', cell: (row: SessionInfo) => row.role },
          {
            key: 'state',
            name: 'Doing',
            cell: (row: SessionInfo) =>
              `${row.state ?? 'hidden'}${row.waiting_on ? `, waiting on ${row.waiting_on}` : ''}`,
          },
          { key: 'since', name: 'Since', cell: (row: SessionInfo) => minute(row.since) },
          {
            key: 'query',
            name: 'Last statement',
            cell: (row: SessionInfo) => <Mono>{row.query}</Mono>,
          },
        ]}
        rows={rows.data ?? []}
        getKey={(row) => String(row.pid)}
        onOpen={(row) => setAsking(row.pid)}
      />
      {asking !== null ? (
        <Change
          title="The session"
          open
          onClose={() => setAsking(null)}
          fields={[]}
          input={inputOf}
          statements={() => [endSessionStatement(asking, true)]}
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </>
  )
}
