import { type ColumnInfo, insertStatement } from '@platform/core'
import { limit, planImport } from '../data/csv.ts'
import { inputOf } from '../definitions/fields.tsx'
import { Change } from '../kit/Change.tsx'

/**
 * Rows added from a CSV file: its columns are matched to the columns of the table by
 * their names, and each row is one INSERT, as you, in one transaction. If PostgreSQL
 * refuses one, none of them is written.
 */
export function ImportCsv(props: {
  schema: string
  table: string
  /** The columns of the table, as the catalog holds them. */
  columns: ColumnInfo[]
  onClose(): void
  onRan?(): void
}) {
  return (
    <Change
      title="Rows from a CSV file"
      open
      label="Add the rows"
      onClose={props.onClose}
      fields={[{ name: 'file', label: 'The file', kind: 'file', accept: '.csv,text/csv' }]}
      input={inputOf}
      statements={(form) => {
        const text = String(form.file ?? '')
        if (!text) throw new Error('Choose the file to read.')
        const plan = planImport(props.columns, text)
        if (plan.rows.length > limit)
          throw new Error(
            `The file holds ${plan.rows.length} rows, and a file may hold ${limit}. For a whole table, use psql's \\copy.`
          )
        return plan.rows.map((values) => insertStatement(props.schema, props.table, values))
      }}
      onRan={props.onRan}
    />
  )
}
