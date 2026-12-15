import { Text } from '@mantine/core'
import type { TableColumn } from '@platform/core'
import type { ReactNode } from 'react'
import { momentOf } from '../session/settings.ts'
import { grouped, wordsOf } from '../ui/words.ts'
import { drawnBy } from './renderers.ts'
import type { Row } from './table.ts'

/** What a cell with nothing in it shows. */
const nothing = (
  <Text span c="dimmed" size="sm">
    —
  </Text>
)

/**
 * What a cell of a list shows: the name of the row a key points at, a number or a moment as
 * it is read, and anything else in its own words — or what the site's own renderer draws of
 * it, where the column names one. `names` holds the names of the rows the keys of the rows
 * in view point at, by column and id. A cell of a row that is to be made is `blank`: it has
 * no nothing to show, where any other empty cell shows one.
 */
export function cell(
  c: TableColumn,
  value: unknown,
  row: Row,
  names: Record<string, string>,
  blank = false
): ReactNode {
  return drawnBy(c, 'list', value, row, () => {
    if (c.relation && value) return names[`${c.name}:${value}`] ?? wordsOf(value)
    if (c.kind === 'boolean')
      return value === null || value === undefined ? '' : value ? 'yes' : 'no'
    if (value === null || value === undefined) return blank ? null : nothing
    // A number and a moment are drawn as they are read; what they are is in the cell's own
    // words, which is what a copy, a search and a CSV hold.
    if (c.kind === 'moment' || c.kind === 'integer' || c.kind === 'number')
      return (
        <Text span title={wordsOf(value)}>
          {c.kind === 'moment' ? momentOf(value) : grouped(value)}
        </Text>
      )
    return wordsOf(value)
  })
}
