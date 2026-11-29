import type { ColumnInfo, Filter } from '@platform/core'
import type { View } from '../data/view.ts'
import { ExportCsv } from './ExportCsv.tsx'
import { ImportCsv } from './ImportCsv.tsx'
import { SaveLayout } from './SaveLayout.tsx'

/**
 * The list's own dialogs: a layout saved, the rows as a file, and rows added from one.
 * Each of them shows what it would write before anything is written.
 */
export function ListDialogs(props: {
  schema: string
  table: string
  /** The relation the list is of, as the address names it. */
  relation: string
  view: View
  kind: string
  /** The columns of the table, as the catalog holds them. */
  columns: ColumnInfo[]
  /** The columns the reader may read: the file holds these, and no others. */
  readable: string[]
  filter: Filter
  sort: string[]
  saving: boolean
  exporting: boolean
  importing: boolean
  onClose(what: 'saving' | 'exporting' | 'importing'): void
  onRan(): void
}) {
  return (
    <>
      {props.saving ? (
        <SaveLayout
          relation={props.relation}
          view={props.view}
          kind={props.kind}
          onClose={() => props.onClose('saving')}
        />
      ) : null}
      {props.exporting ? (
        <ExportCsv
          schema={props.schema}
          table={props.table}
          columns={props.readable}
          filter={props.filter}
          sort={props.sort}
          onClose={() => props.onClose('exporting')}
        />
      ) : null}
      {props.importing ? (
        <ImportCsv
          schema={props.schema}
          table={props.table}
          columns={props.columns}
          onClose={() => props.onClose('importing')}
          onRan={props.onRan}
        />
      ) : null}
    </>
  )
}
