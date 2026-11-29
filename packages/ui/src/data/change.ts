import { insertStatement, linkStatements, updateStatement } from '@platform/core'
import { useMemo } from 'react'
import type { Column } from '../columns/types.ts'
import type { Statement as Run } from './run.ts'
import { written } from './rows.ts'

/**
 * The change a row's form holds: the statements that would write it, and the values it
 * holds. A new row is an INSERT, a row that is there is an UPDATE under the version the
 * reader saw, and a link is the difference from what the reader saw. Nothing is written
 * until these are shown and run.
 */
export function useChange(props: {
  /** Whether the row is a new one: its statement is an INSERT rather than an UPDATE. */
  fresh: boolean
  /** The columns of the table, as the catalog holds them. */
  columns: Column[]
  /** The row as it was read. */
  row?: Record<string, unknown>
  /** The links of the row, as the reader may read them. */
  links?: Record<string, string[]>
  /** What the form holds. */
  values: Record<string, unknown>
  /** Whether the form is filled: until it is, there is no change. */
  filled: boolean
  schema: string
  table: string
}): { statements: Run[]; values: Record<string, unknown> } | null {
  const { columns, fresh, links, row, schema, table, values: held } = props
  return useMemo(() => {
    const statements: Run[] = []
    let values: Record<string, unknown> = {}
    if (fresh) {
      // A new row: what is given is written, and what is not keeps its DEFAULT.
      values = written(columns, held).values
      // An empty input is nothing: the column's DEFAULT applies, as PostgreSQL has it.
      values = Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== '' && value !== null)
      )
      if (Object.keys(values).length) statements.push(insertStatement(schema, table, values))
    } else {
      if (!row) return null
      values = written(columns, held, row).values
      if (Object.keys(values).length)
        statements.push({
          ...updateStatement(
            schema,
            table,
            String(row.id ?? ''),
            values,
            row.version as number
          ),
          // The row must change: a row that is gone, or held by a policy, is a refusal.
          expect: 1,
        })
    }
    // A link is a row of the join table: what is added and what is taken away is said
    // before it runs, as any other change of a row is.
    for (const column of columns) {
      if (column.link?.kind !== 'links') continue
      const current = (links?.[column.name] ?? []).map(String)
      const wanted = (held[column.name] as string[] | undefined) ?? []
      statements.push(
        ...linkStatements(
          column.link.path,
          String(row?.id ?? ''),
          wanted.filter((one) => !current.includes(one)),
          current.filter((one) => !wanted.includes(one))
        )
      )
    }
    if (!statements.length) return null
    return { statements, values }
  }, [columns, fresh, links, row, schema, table, held])
}
