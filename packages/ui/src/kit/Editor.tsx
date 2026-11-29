/** @jsxImportSource react */
import { useEffect, useRef } from 'react'

/**
 * The one editor: the value as PostgreSQL's own text, and what was typed. It holds the
 * edit while the row is read again, and the row is left as the reader typed it.
 */
export function Editor<Row>(props: {
  row: Row
  column: { key: string }
  onChange(row: Row): void
  onClose(save: boolean, focus: boolean): void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const held = (props.row as Record<string, unknown>)[props.column.key]
  return (
    <input
      ref={ref}
      className="kit-cell-editor"
      aria-label={String(props.column.key)}
      value={held === null || held === undefined ? '' : String(held)}
      onChange={(event) =>
        props.onChange({ ...props.row, [props.column.key]: event.target.value } as Row)
      }
      onBlur={() => props.onClose(true, false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          props.onClose(true, false)
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          props.onClose(false, false)
        }
      }}
    />
  )
}
