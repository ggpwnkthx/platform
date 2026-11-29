import { GroupPage } from '../kit/GroupPage.tsx'
import { Note } from '../kit/text.tsx'

/**
 * What the page says of itself: how many rows it holds, and which page of them it shows.
 * A group that is open says of its own pages, and turns them from here.
 */
export function ListNote(props: {
  /** The rows that were read, and how many there are. */
  total: number | null
  page: number
  /** The group that is open, if one is: it reads its own pages. */
  group?: { key: string; page: number } | null
  /** How many groups PostgreSQL counted. */
  groups: number
  /** How many pages the group holds. */
  pages?: number
  onTurn?(delta: number): void
}) {
  return (
    <>
      <Note>
        {props.group
          ? `${props.group.key}: ${props.total ?? 0} rows · page ${props.group.page}`
          : props.total === null
            ? 'Reading…'
            : `${props.total} rows · page ${props.page}`}
      </Note>
      {props.group ? (
        <GroupPage
          group={props.group.key}
          page={props.group.page}
          pages={props.pages ?? 1}
          onTurn={(delta) => props.onTurn?.(delta)}
        />
      ) : null}
    </>
  )
}
