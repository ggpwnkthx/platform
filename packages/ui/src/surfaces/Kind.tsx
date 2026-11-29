import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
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
export function KindTable<Row>(props: {
  kind: Kind<Row>
  where: Where
  /** The row to open, by its key: the model opens on it when the reader asked for it. */
  open?: string
}) {
  const { db, catalog, presentations, identity } = useSession()
  const { kind, where } = props
  const ctx = { catalog, presentations, identity, where, changing: false }
  const rows = useQuery({
    queryKey: ['kind', session.age(), kind.name, JSON.stringify(where)],
    queryFn: () => kind.read(db, where, ctx),
  })
  const [change, setChange] = useState<{ row?: Row } | null>(null)
  const opened = useRef<string | null>(null)
  // The reader asked for a row of this kind: it opens when it is read.
  useEffect(() => {
    if (!props.open || !rows.data || opened.current === props.open) return
    const found = rows.data.find((row) => kind.key(row) === props.open)
    if (!found) return
    opened.current = props.open
    setChange({ row: found })
  }, [rows.data, props.open, kind])
  const changing = change?.row !== undefined
  const fields = typeof kind.fields === 'function' ? kind.fields({ ...ctx, changing }) : kind.fields
  const may = kind.may?.(where, ctx) !== false
  const mayRow = (row: Row) => may && (kind.mayRow?.(row, where, ctx) ?? true)
  /** A row is opened: a row that is a place leads to it, and one that may be changed opens. */
  const open = (row: Row) => {
    const to = kind.to?.(row, where)
    if (to) {
      location.hash = to
      return
    }
    if (mayRow(row)) setChange({ row })
  }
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
        onOpen={open}
        onExpand={open}
      />
      <Actions>
        {kind.create && may ? (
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
          fields={fields}
          input={inputOf}
          statements={(form) =>
            change.row
              ? (kind.update?.(form, where, change.row, ctx) ?? [])
              : (kind.create?.(form, where, ctx) ?? [])
          }
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </>
  )
}
