/** @jsxImportSource react */
import { Button } from './controls.tsx'
import { Actions } from './Page.tsx'

/**
 * The pages of a group that is open: the group reads its own pages from PostgreSQL, and
 * the reader turns them from here. The table's own page is its own, and is left alone.
 */
export function GroupPage(props: {
  /** The group that is open, by the value of the grouped column. */
  group: string
  /** Which page of the group is shown. */
  page: number
  /** How many pages the group holds. */
  pages: number
  onTurn(delta: number): void
}) {
  return (
    <Actions>
      <Button disabled={props.page <= 1} onClick={() => props.onTurn(-1)}>
        Previous page
      </Button>
      <Button disabled={props.page >= props.pages} onClick={() => props.onTurn(1)}>
        Next page
      </Button>
      <span className="kit-note">
        {props.group}: page {props.page} of {props.pages}
      </span>
    </Actions>
  )
}
