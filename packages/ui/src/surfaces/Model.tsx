import { useQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { Change } from '../kit/Change.tsx'
import { Button } from '../kit/controls.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Actions, Page } from '../kit/Page.tsx'
import { inputOf } from '../definitions/fields.tsx'
import { columns } from '../definitions/columns.ts'
import { type Kind, tables } from '../definitions/kinds.ts'
import { session, useSession } from '../session/session.ts'

/**
 * The model: what a schema or a table holds, and what may be changed about it. Every kind
 * is the same surface — a table of them, and a form that says what it would do.
 */
export function Model() {
  const params = useParams({ strict: false }) as { schema?: string; table?: string }
  const { db, catalog, presentations } = useSession()
  const schema = params.schema ?? ''
  const table = params.table
  const kind = (table ? columns : tables) as unknown as Kind
  const where = { schema, table }
  const rows = useQuery({
    queryKey: ['model', session.age(), schema, table, kind.name],
    queryFn: () => kind.read(db, where, { catalog, presentations }),
  })
  const [change, setChange] = useState<{ row?: Record<string, unknown> } | null>(null)
  const grid = (kind.columns ?? []).map((column) => ({
    key: column.source,
    name: column.label,
    cell: (row: Record<string, unknown>) => said(row[column.source]),
  }))
  return (
    <Page title={table ?? schema}>
      <Grid
        columns={grid}
        rows={rows.data ?? []}
        getKey={(row) => kind.key(row)}
        onOpen={(row) => setChange({ row })}
      />
      <Actions>
        {kind.create && kind.may?.(where, { catalog, presentations }) !== false ? (
          <Button kind="primary" onClick={() => setChange({})}>
            Add a {kind.noun}
          </Button>
        ) : null}
      </Actions>
      {change ? (
        <Change
          title={change.row ? `The ${kind.noun}` : `A new ${kind.noun}`}
          open
          onClose={() => setChange(null)}
          defaults={kind.defaults?.(where, change.row) ?? {}}
          fields={kind.fields}
          input={inputOf}
          statements={(form) =>
            change.row
              ? (kind.update?.(form, where, change.row) ?? [])
              : (kind.create?.(form, where) ?? [])
          }
          // The statement stays in view, so the reader sees what ran; the rows are read again.
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </Page>
  )
}

const said = (value: unknown) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
