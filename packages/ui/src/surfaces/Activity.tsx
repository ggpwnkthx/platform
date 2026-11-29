import { useParams } from '@tanstack/react-router'
import type { ActivityInfo } from '@platform/core'
import { minute, textOf } from '../columns/values.ts'
import { changed, useActivity } from '../data/activity.ts'
import { Grid } from '../kit/Grid.tsx'
import { Mono } from '../kit/marks.tsx'
import { Page } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'

/**
 * What was done: the revisions the reader may read, newest first. A schema's owners read
 * its history; the rest of it is cut to the columns they may select.
 */
export function Activity() {
  const { schema } = useParams({ from: '/activity/$schema' })
  const revisions = useActivity(schema)
  const rows = revisions.data ?? []
  return (
    <Page title="Activity">
      <Note>
        Every INSERT, UPDATE and DELETE is logged, from any client. A schema’s owners read its
        history, cut to the columns they may select.
      </Note>
      <Grid
        columns={[
          {
            key: 'at',
            name: 'When',
            cell: (row: ActivityInfo) => <Mono>{minute(row.at)}</Mono>,
          },
          { key: 'actor', name: 'Who', cell: (row: ActivityInfo) => row.actor },
          { key: 'operation', name: 'What', cell: (row: ActivityInfo) => row.operation },
          {
            key: 'table',
            name: 'Table',
            cell: (row: ActivityInfo) => `${row.schema_name}.${row.table_name}`,
          },
          {
            key: 'row',
            name: 'Row, as it changed',
            cell: (row: ActivityInfo) => {
              const keys = changed(row)
              if (!keys.length) return <Mono>{String(row.after_row?.id ?? '').slice(0, 8)}</Mono>
              return keys
                .map(
                  (key) =>
                    `${key}: ${textOf(row.before_row?.[key]) || '—'} → ${
                      textOf(row.after_row?.[key]) || '—'
                    }`
                )
                .join(' · ')
            },
          },
        ]}
        rows={rows}
        getKey={(row) => String(row.id)}
        gutter
      />
      {revisions.isLoading ? <Note>Reading…</Note> : null}
    </Page>
  )
}
