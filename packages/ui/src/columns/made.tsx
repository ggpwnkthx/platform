import { type RelationInfo, madeLinkStatement, madeRelationStatement } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { inputOf, type Field } from '../definitions/fields.tsx'
import type { Column } from './types.ts'

/** The columns of a table as the fields of a form: what a new row of it may hold. */
export const fieldsOf = (columns: Column[]): Field[] =>
  columns
    .filter((column) => column.column?.can_insert && !column.system && !column.computed)
    .map((column) => ({
      name: column.name,
      label: column.label,
      kind: column.choices?.length
        ? ('choice' as const)
        : column.kind === 'integer' || column.kind === 'number'
          ? ('number' as const)
          : ('text' as const),
      choices: column.choices?.map((one) => [one, one] as const),
    }))

/**
 * A row made in place: it is linked to the row that holds it in the same statement, so the
 * new row's id never leaves it and one transaction holds both.
 */
export function Made(props: {
  title: string
  /** The fields of the new row. */
  fields: Field[]
  /** The row that is made. */
  schema: string
  table: string
  /** The link it is written with, when the rows are linked through a join table. */
  link?: { schema: string; table: string; fk: string; target: string; id: string }
  /** The row that points at it, when a column of it holds the new row. */
  relation?: {
    schema: string
    table: string
    column: string
    id: string
    version: number | string
  }
  onClose(): void
}) {
  return (
    <Change
      title={props.title}
      open
      label="Make it"
      onClose={props.onClose}
      fields={props.fields}
      input={inputOf}
      statements={(form) => {
        const values = Object.fromEntries(
          Object.entries(form).filter(([, value]) => value !== '' && value !== null)
        )
        if (props.link)
          return [
            madeLinkStatement({
              schema: props.schema,
              table: props.table,
              values,
              link: props.link,
            }),
          ]
        return [
          madeRelationStatement({
            schema: props.schema,
            table: props.table,
            values,
            relation: props.relation!,
          }),
        ]
      }}
    />
  )
}

/** The relation a column holds, if it holds one. */
export const relationOf = (column: Column): RelationInfo | undefined => column.relation
