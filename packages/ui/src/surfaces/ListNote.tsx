import { Note } from '../kit/text.tsx'

/**
 * What the list says of itself: how many rows it holds. The rows are read in windows as
 * the reader scrolls, and a group that is open says of its own rows.
 */
export function ListNote(props: {
  /** The rows that were read, and how many there are. */
  total: number | null
  /** The group that is open, if one is: it reads its own rows. */
  group?: { key: string } | null
}) {
  return (
    <Note>
      {props.group
        ? `${props.group.key}: ${props.total ?? 0} rows`
        : props.total === null
          ? 'Reading…'
          : `${props.total} rows`}
    </Note>
  )
}
