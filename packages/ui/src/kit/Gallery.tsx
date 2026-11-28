/** @jsxImportSource react */
import type { Column } from './Grid.tsx'

/**
 * A gallery: the rows as cards of text. A card names itself by its first column, and holds
 * the rest. Nothing is a picture: `img-src` stays 'self', so a card cannot show an image
 * held in a column.
 */
export function Gallery<Row>(props: {
  columns: Column<Row>[]
  rows: Row[]
  getKey(row: Row): string
  onOpen?(row: Row): void
}) {
  const { columns, rows } = props
  const first = columns[0]
  return (
    <div className="kit-gallery">
      {rows.map((row) => (
        <article key={props.getKey(row)} className="kit-gallery__card">
          {first ? (
            <button type="button" className="kit-gallery__name" onClick={() => props.onOpen?.(row)}>
              {first.text?.(row) ?? ''}
            </button>
          ) : null}
          {columns.slice(1).map((column) => (
            <p key={column.key} className="kit-gallery__field">
              <span className="kit-gallery__label">{column.name}</span>
              {column.cell(row)}
            </p>
          ))}
        </article>
      ))}
    </div>
  )
}
