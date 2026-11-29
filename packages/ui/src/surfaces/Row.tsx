import { useNavigate, useParams } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useChange } from '../data/change.ts'
import { placeOf } from '../columns/resolve.ts'
import { useRowLinks } from '../data/links.ts'
import type { Column } from '../columns/types.ts'
import { useColumns, useRow } from '../data/rows.ts'
import { run, type Statement as Run } from '../data/run.ts'
import { fieldOf } from '../columns/field.tsx'
import { Button } from '../kit/controls.tsx'
import { Actions, Aside, Form, Page, Split } from '../kit/Page.tsx'
import { Refusal } from '../kit/said.tsx'
import { Statement, type Standing } from '../kit/Statement.tsx'
import { useStore } from '../kit/store.ts'
import { Inputs, Note } from '../kit/text.tsx'
import { useGuard } from '../data/guard.ts'
import { RemoveRow } from './RemoveRow.tsx'
import { UnsavedChanges } from './UnsavedChanges.tsx'
import { WithRelated } from './WithRelated.tsx'

/**
 * One row: the fields of its table, and the statement that writes it. Nothing is written
 * until the statement is run, and what runs is exactly what is shown.
 */
export function Row() {
  const { resource, key } = useParams({ from: '/$resource/$key' })
  const { schema, table } = placeOf(resource ?? '')
  // A row that is not there yet: the page is the form of a new one, and its statement is
  // an INSERT rather than an UPDATE.
  const fresh = key === 'new'
  const columns = useColumns(resource ?? '')
  const row = useRow(schema, table, fresh ? '' : (key ?? ''))
  // The links of the row, as the reader may read them: the rows it is linked to.
  const links = useRowLinks(schema, table, key ?? '', columns.data ?? [])
  const store = useStore<Record<string, unknown>>({})
  const navigate = useNavigate()
  // The guard: leaving the page with a change not written asks first.
  const guard = useGuard()
  // The change runs as the reader, and the statement says where it stands.
  const applied = useMutation({
    mutationFn: (statements: Run[]) => run(statements),
    // A new row has no key to be read by, so the reader lands on the grid, where the
    // newest row is first.
    onSuccess: () => {
      // The change is written: the page may be left.
      guard.allow()
      if (fresh)
        void navigate({ to: '/$resource', params: { resource }, search: { sort: '-created_at' } })
    },
  })
  // Whether the row has links at all: the form waits for them when it does.
  const hasLinks = (columns.data ?? []).some((one) => one.link?.kind === 'links')
  // The links of the row, under the name of the column that holds them.
  const heldLinks = useMemo(() => ({ ...(links.data ?? {}) }), [links.data])
  // The form starts with what the row holds, and is reset once for it.
  const loaded = useRef<string | null>(null)
  // What the reader has said is not lost when the row arrives late.
  const said = useRef(false)
  useEffect(() => {
    // The columns say whether the row has links at all; the form waits for them.
    if (!columns.data) return
    if (!row.data) return
    // The links of the row are read beside it; the form waits for them.
    if (hasLinks && !links.data) return
    const id = String(row.data.id)
    if (loaded.current === id) return
    const another = loaded.current !== null
    loaded.current = id
    const all = { ...row.data, ...heldLinks }
    if (another || !said.current) store.reset(all)
    else store.merge(all)
    said.current = false
  }, [row.data, links.data, columns.data, hasLinks, heldLinks, store.reset, store.merge])
  // The change the form holds, and the statements that would write it.
  const change = useChange({
    fresh,
    columns: columns.data ?? [],
    row: row.data,
    links: links.data,
    values: store.values,
    filled: loaded.current === String(row.data?.id ?? ''),
    schema,
    table,
  })
  // The statement that ran stays in view for a moment, so the reader sees what ran.
  const shown = change ?? (applied.isSuccess ? { statements: applied.variables } : null)
  const standing: Standing = applied.isPending
    ? 'running'
    : applied.isSuccess
      ? 'ran'
      : applied.isError
        ? 'refused'
        : 'shown'
  const fields = (columns.data ?? []).filter((column) => !column.system && !column.computed)
  const [removing, setRemoving] = useState(false)
  // The reader has changed something: the form holds a change that is not written.
  const [touched, setTouched] = useState(false)
  guard.setStaged(touched && change && !applied.isSuccess ? 1 : 0)
  // The field of a column, as the reader may meet it.
  const field = (column: Column) =>
    fieldOf({
      column,
      row: row.data,
      schema,
      table,
      value: store.values[column.name] ?? row.data?.[column.name] ?? null,
      set: (value) => {
        said.current = true
        setTouched(true)
        // A change made after a write is a change that is not written: the guard holds again.
        applied.reset()
        store.set(column.name, value)
      },
    })
  return (
    <WithRelated>
      <Page title={fresh ? `A new row of ${table}` : `${table} · ${String(row.data?.id ?? '')}`}>
        <Split>
          <Form>
            <Inputs fields={fields.map((column) => ({ key: column.name, input: field(column) }))} />
          </Form>
          <Aside label="The row">
            <Note>id {String(row.data?.id ?? '')}</Note>
            <Note>version {String(row.data?.version ?? '')}</Note>
            <Note>made by {String(row.data?.created_by ?? '')}</Note>
          </Aside>
        </Split>
        {removing && row.data ? (
          <RemoveRow
            schema={schema}
            table={table}
            id={String(row.data.id ?? '')}
            version={row.data.version as number}
            onClose={() => setRemoving(false)}
            onRan={() => void navigate({ to: '/$resource', params: { resource } })}
          />
        ) : null}
        {applied.isError ? <Refusal error={applied.error} /> : null}
        <UnsavedChanges
          staged={touched && change && !applied.isSuccess ? 1 : 0}
          said="changes"
          blocker={guard.blocker}
        />
        {shown ? (
          <Statement
            sql={shown.statements.map((one) => one.sql)}
            values={shown.statements.map((one) => one.parameters)}
            standing={standing}
            caption="Runs as you, in one transaction"
          />
        ) : null}
        <Actions>
          <Button
            onClick={() => {
              // The reader has said that the page may be left: the change is left behind.
              guard.allow()
              void navigate({ to: '/$resource', params: { resource } })
            }}
          >
            Discard
          </Button>
          {fresh ? null : (
            <Button kind="danger" onClick={() => setRemoving(true)}>
              Delete
            </Button>
          )}
          <Button
            kind="primary"
            disabled={!change || applied.isPending || applied.isSuccess}
            onClick={() => {
              // Exactly the statement that is shown is the one that runs.
              if (!change) return
              applied.mutate(change.statements)
            }}
          >
            {fresh ? 'Insert' : 'Update'}
          </Button>
        </Actions>
      </Page>
    </WithRelated>
  )
}
