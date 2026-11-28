/** @jsxImportSource react */
import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useMemo } from 'react'
import { run, type Statement as Run } from '../data/run.ts'
import type { Field } from '../definitions/fields.ts'
import { Button } from './controls.tsx'
import { Drawer } from './dialog.tsx'
import { Refusal } from './said.tsx'
import { Statement, type Standing } from './Statement.tsx'
import { useStore } from './store.ts'

/**
 * Every change to the model or to access goes through here: the form, the SQL it writes —
 * shown before the button that runs it — and PostgreSQL's answer. Nothing runs unseen, and
 * what runs is exactly what is shown: one transaction, as the reader.
 */
export interface ChangeProps {
  title: string
  open: boolean
  onClose(): void
  /** What the form starts with. */
  defaults?: Record<string, unknown>
  /** The fields the form asks for, as data. */
  fields: Field[]
  /**
   * The statements the form asks for; throwing says why there are none yet. A statement is
   * its text, or its text with the values it holds.
   */
  statements(form: Record<string, unknown>): readonly (string | Run)[]
  /** What the form's fields are drawn by: the generator of the kinds. */
  input(field: Field, value: unknown, set: (value: unknown) => void): ReactNode
  label?: string
  danger?: boolean
  /** False where the statements cannot run inside a transaction: each runs on its own. */
  atomic?: boolean
  /** Called with the form once its statements have run: a rename follows the thing to its new name. */
  onRan?(form: Record<string, unknown>): void
}

export function Change(props: ChangeProps) {
  const store = useStore<Record<string, unknown>>(props.defaults ?? {})
  const change = useMemo(() => {
    try {
      const sql = props.statements(store.values)
      // A kind says only what a change is; a form that asks for none is said here, once.
      if (!sql.length) throw new Error('Nothing is changed yet.')
      return { sql, problem: null }
    } catch (problem) {
      return {
        sql: [] as string[],
        problem: problem instanceof Error ? problem.message : String(problem),
      }
    }
  }, [props.statements, store.values])
  const applied = useMutation({
    mutationFn: (sql: readonly (string | Run)[]) => run(sql, props.atomic !== false),
    onSuccess: () => props.onRan?.(store.values),
  })
  const standing: Standing = applied.isPending
    ? 'running'
    : applied.isSuccess
      ? 'ran'
      : applied.isError
        ? 'refused'
        : 'shown'
  return (
    <Drawer title={props.title} open={props.open} onClose={props.onClose}>
      <div data-change>
        {props.fields.map((field) =>
          props.input(field, store.values[field.name], (value) => store.set(field.name, value))
        )}
        {change.problem ? <p className="kit-note">{change.problem}</p> : null}
        <Statement
          sql={change.sql.map((one) => (typeof one === 'string' ? one : one.sql))}
          values={change.sql.map((one) => (typeof one === 'string' ? [] : one.parameters))}
          standing={standing}
          caption="Runs as you, in one transaction"
        />
        <Refusal error={applied.error} />
        <div className="kit-actions">
          <Button onClick={props.onClose}>Cancel</Button>
          <Button
            kind={props.danger ? 'danger' : 'primary'}
            disabled={!change.sql.length || applied.isPending || applied.isSuccess}
            onClick={() => applied.mutate(change.sql)}
          >
            {props.label ?? 'Run'}
          </Button>
        </div>
      </div>
    </Drawer>
  )
}
