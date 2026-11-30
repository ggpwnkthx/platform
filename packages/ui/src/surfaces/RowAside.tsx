import { useNavigate } from '@tanstack/react-router'
import { minute, textOf } from '../columns/values.ts'
import { changed, useActivity } from '../data/activity.ts'
import { usePointingRows } from '../data/pointing.ts'
import { Aside } from '../kit/Page.tsx'
import { Pointing } from '../kit/Pointing.tsx'
import { Revisions } from '../kit/Revisions.tsx'
import { Note } from '../kit/text.tsx'

/**
 * The aside of a row: what is known of it, what points at it, and what was done to it.
 * The rows that point at it open where they are met, and the revisions say what each
 * change changed.
 */
export function RowAside(props: {
  schema: string
  table: string
  /** The row's own id, when it is a row that is there. */
  id: string
  row: Record<string, unknown> | undefined
}) {
  const navigate = useNavigate()
  const pointing = usePointingRows(props.schema, props.table, props.id)
  const revisions = useActivity(props.schema, props.table, props.id, 20)
  return (
    <Aside label="The row">
      <Note>id {String(props.row?.id ?? '')}</Note>
      <Note>version {String(props.row?.version ?? '')}</Note>
      <Note>made by {String(props.row?.created_by ?? '')}</Note>
      <Pointing
        groups={pointing.data ?? []}
        onOpen={(schema, table, id) =>
          void navigate({
            to: '/$resource/$key',
            params: { resource: `${schema}.${table}`, key: id },
          })
        }
      />
      <Revisions
        revisions={(revisions.data ?? []).map((revision) => ({
          at: minute(revision.at),
          who: revision.actor,
          what: revision.operation,
          changes: changed(revision).map((column) => ({
            column,
            before: textOf(revision.before_row?.[column]) || '—',
            after: textOf(revision.after_row?.[column]) || '—',
          })),
        }))}
      />
    </Aside>
  )
}
