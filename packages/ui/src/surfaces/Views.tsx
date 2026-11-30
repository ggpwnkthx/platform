import type { ColumnWidths } from 'react-data-grid'
import { FormView } from '../kit/FormView.tsx'
import { Gallery } from '../kit/Gallery.tsx'
import { Grid, type Column, type Group } from '../kit/Grid.tsx'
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
  /** The cards of each group, as that group reads its own rows. */
  stacks?: Record<string, Row[]>
  /** The groups the rows are gathered into, as PostgreSQL counts them. */
  groups?: Group[]
  /** The group that is open: its rows are the rows given. */
  openGroup?: string | null
  /** A group is opened, or closed again. */
  onGroup?(group: Group): void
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
  /** The rows that are chosen, and how the choice is changed. */
  selected?: ReadonlySet<string>
  onSelect?(ids: ReadonlySet<string>): void
  /**
   * A range of cells may be chosen: a rectangle, copied as TSV, and pasted as a change
   * that is staged.
   */
  range?: {
    write(cells: { row: Row; column: string; text: string }[]): void
  }
  /** A cell's own menu: what may be done to the value it holds. */
  menu?(row: Row, column: string): { said: string; onClick?(): void; disabled?: boolean }[]
  /** A new row may be made in the grid: it is a line at the end of it. */
  onNew?(): void
  /** The row that is being made: it is the last line of the grid. */
  fresh?: Row | null
  /** Another window of rows is read when the reader scrolls towards the end of them. */
  onMore?(): void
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
        stacks={props.stacks ?? {}}
        groups={Object.fromEntries((props.groups ?? []).map((one) => [one.key, one.count]))}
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
      groups={props.groups}
      openGroup={props.openGroup}
      onGroup={props.onGroup}
      getKey={props.getKey}
      gutter
      onOpen={props.onOpen}
      onEdit={props.onEdit}
      onExpand={props.onExpand}
      selected={props.selected}
      onSelect={props.onSelect}
      widths={props.widths}
      onWidths={props.onWidths}
      onReorder={props.onReorder}
      range={props.range}
      menu={props.menu}
      onNew={props.onNew}
      fresh={props.fresh}
      onMore={props.onMore}
    />
  )
}
