import type { ColumnWidths } from 'react-data-grid'
import { FormView } from '../kit/FormView.tsx'
import { Gallery } from '../kit/Gallery.tsx'
import { Grid, type Column } from '../kit/Grid.tsx'
import { Kanban } from '../kit/Kanban.tsx'

/**
 * The rows as the reader asks to see them: a grid, a gallery of cards, a kanban of columns,
 * or a form of one row at a time. They read the same rows, in the same order; only the
 * shape of them differs.
 */
export function Views<Row>(props: {
  kind: string
  columns: Column<Row>[]
  rows: Row[]
  /** The column the rows are grouped by, and how many rows each group holds. */
  groupBy?: string
  counts?: Record<string, number>
  getKey(row: Row): string
  onOpen(row: Row): void
  onEdit(row: Row, column: string, value: unknown): void
  widths?: ColumnWidths
  onWidths?(widths: ColumnWidths): void
  onReorder?(source: string, target: string): void
  /** Which row of the page a form holds. */
  at: number
  onStep(step: number): void
  /** A card is moved to another column: the change is staged, as an edit is. */
  onMove(row: Row, to: string): void
  /** A row is opened in place. */
  onExpand?(row: Row): void
}) {
  const { kind, rows } = props
  if (kind === 'gallery') {
    return (
      <Gallery columns={props.columns} rows={rows} getKey={props.getKey} onOpen={props.onOpen} />
    )
  }
  if (kind === 'kanban') {
    return (
      <Kanban
        columns={props.columns}
        rows={rows}
        groupBy={props.groupBy ?? ''}
        groups={props.counts ?? {}}
        getKey={props.getKey}
        onOpen={props.onOpen}
        onMove={props.onMove}
      />
    )
  }
  if (kind === 'form') {
    return <FormView columns={props.columns} rows={rows} at={props.at} onStep={props.onStep} />
  }
  return (
    <Grid
      columns={props.columns}
      rows={rows}
      groupBy={props.groupBy}
      counts={props.counts}
      getKey={props.getKey}
      gutter
      onOpen={props.onOpen}
      onEdit={props.onEdit}
      onExpand={props.onExpand}
      widths={props.widths}
      onWidths={props.onWidths}
      onReorder={props.onReorder}
    />
  )
}
