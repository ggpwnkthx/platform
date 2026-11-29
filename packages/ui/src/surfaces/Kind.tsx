import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Where } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { Button } from '../kit/controls.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Actions } from '../kit/Page.tsx'
import { Privilege } from '../kit/marks.tsx'
import { inputOf } from '../definitions/fields.tsx'
import type { Kind } from '../definitions/kinds.ts'
import { session, useSession } from '../session/session.ts'

const said = (value: unknown) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/**
 * A table of one kind: the rows it holds, and the change that may be made to them. Every
 * kind is drawn this way, so a column and a role are the same page with other words.
 */
export function KindTable<Row>(props: { kind: Kind<Row>; where: Where; title: string }) {
  const { db, catalog, presentations, identity } = useSession()
  const { kind, where } = props
  const rows = useQuery({
    queryKey: ['kind', session.age(), kind.name, JSON.stringify(where)],
    queryFn: () => kind.read(db, where, { catalog, presentations, identity }),
  })
  const [change, setChange] = useState<{ row?: Row } | null>(null)
  const grid = kind.columns.map((column) => ({
    key: column.source,
    name: column.label,
    cell: (row: Row) => {
      const value = (row as Record<string, unknown>)[column.source]
      const mark = column.mark?.(row)
      if (mark)
        return (
          <Privilege
            name={said(value)}
            held={mark}
            count={Array.isArray(value) ? value.join('/') : undefined}
          />
        )
      return said(value)
    },
  }))
  return (
    <>
      <Grid
        columns={grid}
        rows={rows.data ?? []}
        getKey={(row) => kind.key(row)}
        onOpen={(row) => setChange({ row })}
      />
      <Actions>
        {kind.create && kind.may?.(where, { catalog, presentations, identity }) !== false ? (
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
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </>
  )
}
