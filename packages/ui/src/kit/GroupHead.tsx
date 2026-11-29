/** @jsxImportSource react */

/**
 * The head of a group: what the group is, and how many rows it holds. It stands in the
 * first column of the grid, and it opens the group.
 */
export function GroupHead(props: { name: string; count: number; open: boolean; onOpen(): void }) {
  return (
    <button
      type="button"
      className="kit-grouphead"
      aria-expanded={props.open}
      onClick={props.onOpen}
    >
      <span className="kit-grouphead__name">{props.name}</span>
      <span className="kit-group__count">{props.count}</span>
    </button>
  )
}
