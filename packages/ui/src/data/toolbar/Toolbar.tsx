import { Group } from '@mantine/core'
import type { Filter } from '@platform/core'
import type { ReactNode } from 'react'
import type { Arranged } from '../../ui/arrange.ts'
import type { Field } from '../records.ts'
import { ColumnsMenu } from './ColumnsMenu.tsx'
import { CsvMenu } from './CsvMenu.tsx'
import { FilterButton } from './FilterButton.tsx'
import { GroupSelect } from './GroupSelect.tsx'
import { SearchBox } from './SearchBox.tsx'

/**
 * The controls above a list of rows, the same for every list: the words it is searched for,
 * the conditions it is held to, the columns it shows and which of them stay, the column it
 * is gathered by, and the CSV it gives. What a list has besides — how it is shown, its
 * saved layouts — is given as children and drawn among them, before the CSV; what may be
 * done to the rows it shows is given as `tools` and drawn at the end.
 *
 * A table's rows and rows already read (a statement's answer, the objects of a schema) are
 * both drawn under it, so that neither grows a control of its own.
 */
export function Toolbar(props: {
  search: string
  onSearch: (value: string) => void
  /** The conditions the rows in view are held to, and the columns they may be asked of. */
  filter: Filter
  filterFields: Field[]
  onFilter: (filter: Filter) => void
  /** The arrangement of the columns, and the columns it is of. */
  arranged: Arranged[]
  columns: Field[]
  onArrange: (next: Arranged[]) => void
  /** The column the rows are gathered by, and the columns they may be gathered by. */
  group?: string
  groupFields: Field[]
  onGroup: (column: string | undefined) => void
  onExport: () => void
  mayImport?: boolean
  onImport?: (file: File) => void
  children?: ReactNode
  tools?: ReactNode
}) {
  return (
    <Group gap="xs" wrap="wrap">
      <SearchBox value={props.search} onChange={props.onSearch} />
      <FilterButton fields={props.filterFields} filter={props.filter} onChange={props.onFilter} />
      <ColumnsMenu fields={props.columns} arranged={props.arranged} onChange={props.onArrange} />
      <GroupSelect fields={props.groupFields} value={props.group} onChange={props.onGroup} />
      {props.children}
      <CsvMenu onExport={props.onExport} mayImport={props.mayImport} onImport={props.onImport} />
      {props.tools && (
        <Group ml="auto" gap="xs">
          {props.tools}
        </Group>
      )}
    </Group>
  )
}
