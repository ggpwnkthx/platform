/** @jsxImportSource react */

/**
 * The gutter: the row's number, at the left of the grid. It is the row's handle, and the
 * button in it opens the row.
 */
export function Gutter(props: { at: number; onOpen(): void }) {
  return (
    <button
      type="button"
      className="kit-gutter"
      aria-label={`Open the row ${props.at}`}
      tabIndex={-1}
      onClick={props.onOpen}
    >
      {props.at}
    </button>
  )
}
