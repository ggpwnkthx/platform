import type { ColumnWidths } from 'react-data-grid'
import { Expanded } from '../kit/Expanded.tsx'
import { Grid, type Column, type Group } from '../kit/Grid.tsx'
import { ListNote } from './ListNote.tsx'
import { Views } from './Views.tsx'

/**
 * The list itself: the rows as the reader asks to see them, the row opened in place, and
 * the note that says how many rows there are.
 */
export function ListViews<Row>(props: {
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
  onGroup(group: Group): void
  getKey(row: Row): string
  onOpen(row: Row): void
  onEdit(row: Row, column: string, value: unknown): void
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
  widths?: ColumnWidths
  onWidths?(widths: ColumnWidths): void
  onReorder?(source: string, target: string): void
  /** Which row of the page a form holds. */
  at: number
  onStep(step: number): void
  /** The row opened in place is stepped through, as a form is. */
  onStepExpanded(step: number): void
  /** A card is moved to another column: the change is staged, as an edit is. */
  onMove(row: Row, to: string): void
  /** A row is opened in place. */
  onExpand(row: Row): void
  /** The row opened in place is closed again. */
  onCollapse(): void
  /** The row that is opened in place, and where it is in the page. */
  expanded?: { row: Row; at: number } | null
  /** How many rows there are, and the page that is shown. */
  total: number | null
  page: number
  pages: number
  /** The group that is open, and the page of it that is shown. */
  group?: { key: string; page: number } | null
  onTurnGroup(page: number): void
}) {
  const { expanded, rows } = props
  return (
    <>
      <Views
        kind={props.kind}
        columns={props.columns}
        rows={rows}
        groups={props.groups}
        stacks={props.stacks}
        openGroup={props.openGroup}
        onGroup={props.onGroup}
        getKey={props.getKey}
        onOpen={props.onOpen}
        onEdit={props.onEdit}
        selected={props.selected}
        onSelect={props.onSelect}
        widths={props.widths}
        onWidths={props.onWidths}
        onReorder={props.onReorder}
        range={props.range}
        menu={props.menu}
        onNew={props.onNew}
        fresh={props.fresh}
        at={props.at}
        onStep={props.onStep}
        onMove={props.onMove}
        onExpand={props.onExpand}
      />
      {expanded ? (
        <Expanded
          columns={props.columns}
          row={expanded.row}
          at={expanded.at}
          total={rows.length}
          onStep={props.onStepExpanded}
          onClose={props.onCollapse}
        />
      ) : null}
      <ListNote
        total={props.total}
        page={props.page}
        group={props.group}
        pages={props.pages}
        onTurn={props.onTurnGroup}
      />
    </>
  )
}

export { Grid }
