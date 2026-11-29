import { useQuery } from '@tanstack/react-query'
import { Chooser } from '../kit/chooser.tsx'
import type { Column } from './types.ts'
import { rowsOf } from './related.ts'

/**
 * The rows a row is linked to, as the cell chooses them: the rows of the other table, and
 * the ones the row is linked to now. What is chosen is staged, and the statement that
 * would write it is shown before it runs.
 */
export function LinkChooser(props: {
  column: Column
  row: Record<string, unknown>
  set(value: unknown): void
  close(): void
}) {
  const to = props.column.link!.path
  const rows = useQuery({
    queryKey: ['related', to.target_schema, to.target_table],
    queryFn: () => rowsOf(to.target_schema, to.target_table),
  })
  const choices = (rows.data ?? []).map((row) => [row.id, row.label] as const)
  const staged = (props.row.__staged ?? {}) as Record<string, unknown>
  const links = (props.row.__links ?? {}) as Record<string, string[]>
  const held = (staged[props.column.name] as string[] | undefined) ?? links[props.column.name] ?? []
  return (
    <Chooser
      label="The rows it is linked to"
      value={held.join(',')}
      choices={choices}
      many
      bare
      onChange={(value) => props.set(value ? value.split(',') : [])}
    />
  )
}
