import { linkStatements, updateStatement } from '@platform/core'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { placeOf } from '../columns/resolve.ts'
import { useRowLinks } from '../data/links.ts'
import { useColumns, useRow, written } from '../data/rows.ts'
import { run } from '../data/run.ts'
import { Button } from '../kit/controls.tsx'
import { Actions, Aside, Form, Page, Split } from '../kit/Page.tsx'
import { Refusal } from '../kit/said.tsx'
import { Statement, type Standing } from '../kit/Statement.tsx'
import { useStore } from '../kit/store.ts'
import { Inputs, Note } from '../kit/text.tsx'
import { WithRelated } from './WithRelated.tsx'

/**
 * One row: the fields of its table, and the statement that writes it. Nothing is written
 * until the statement is run, and what runs is exactly what is shown.
 */
export function Row() {
  const { resource, key } = useParams({ from: '/$resource/$key' })
  const { schema, table } = placeOf(resource ?? '')
  const columns = useColumns(resource ?? '')
  const row = useRow(schema, table, key ?? '')
  // The links of the row, as the reader may read them: the rows it is linked to.
  const links = useRowLinks(schema, table, key ?? '', columns.data ?? [])
  const store = useStore<Record<string, unknown>>({})
  const navigate = useNavigate()
  // The change runs as the reader, and the statement says where it stands.
  const applied = useMutation({
    mutationFn: (statements: { sql: string; parameters: readonly unknown[] }[]) => run(statements),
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
    if (!row.data) return
    // The links of the row are read beside it; the form waits for them.
    if (hasLinks && !links.data) return
    const id = String(row.data.id)
    if (loaded.current === id) return
    const another = loaded.current !== null
    loaded.current = id
    if (another || !said.current) store.reset({ ...row.data, ...heldLinks })
    else store.merge(row.data)
    said.current = false
  }, [row.data, links.data, hasLinks, heldLinks, store.reset, store.merge])
  const change = useMemo(() => {
    if (!row.data) return null
    const { values } = written(columns.data ?? [], store.values, row.data)
    const statements: { sql: string; parameters: readonly unknown[] }[] = []
    if (Object.keys(values).length) {
      statements.push(
        updateStatement(
          schema,
          table,
          String(row.data.id ?? ''),
          values,
          row.data.version as number
        )
      )
    }
    // A link is a row of the join table: what is added and what is taken away is said
    // before it runs, as any other change of a row is.
    for (const column of columns.data ?? []) {
      if (column.link?.kind !== 'links') continue
      const current = (links.data?.[column.name] ?? []).map(String)
      const wanted = (store.values[column.name] as string[] | undefined) ?? []
      statements.push(
        ...linkStatements(
          column.link.path,
          String(row.data.id ?? ''),
          wanted.filter((one) => !current.includes(one)),
          current.filter((one) => !wanted.includes(one))
        )
      )
    }
    if (!statements.length) return null
    return { statements, values }
  }, [columns.data, links.data, row.data, schema, table, store.values])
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
  return (
    <WithRelated>
      <Page title={`${table} · ${String(row.data?.id ?? '')}`}>
        <Split>
          <Form>
            <Inputs
              fields={fields.map((column) => ({
                key: column.name,
                input: column.type.input({
                  column,
                  label: column.label,
                  value: store.values[column.name] ?? row.data?.[column.name] ?? null,
                  set: (value) => {
                    said.current = true
                    store.set(column.name, value)
                  },
                }),
              }))}
            />
          </Form>
          <Aside label="The row">
            <Note>id {String(row.data?.id ?? '')}</Note>
            <Note>version {String(row.data?.version ?? '')}</Note>
            <Note>made by {String(row.data?.created_by ?? '')}</Note>
          </Aside>
        </Split>
        {applied.isError ? <Refusal error={applied.error} /> : null}
        {shown ? (
          <Statement
            sql={shown.statements.map((one) => one.sql)}
            values={shown.statements.map((one) => one.parameters)}
            standing={standing}
            caption="Runs as you, in one transaction"
          />
        ) : null}
        <Actions>
          <Button onClick={() => void navigate({ to: '/$resource', params: { resource } })}>
            Discard
          </Button>
          <Button
            kind="primary"
            disabled={!change || applied.isPending || applied.isSuccess}
            onClick={() => {
              // Exactly the statement that is shown is the one that runs.
              if (!change) return
              applied.mutate(change.statements)
            }}
          >
            Update
          </Button>
        </Actions>
      </Page>
    </WithRelated>
  )
}
