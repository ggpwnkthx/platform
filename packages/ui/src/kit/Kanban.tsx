/** @jsxImportSource react */
import { useState } from 'react'
import type { Column } from './Grid.tsx'
import { Menu } from './menu.tsx'

/**
 * A kanban: the rows as cards in the columns of the field they are grouped by. A card is
 * dragged from one column to another, or moved with the menu, which is how a card is moved
 * without a mouse. A move is an edit of the grouped column, staged as one; nothing is
 * written until the statement is run.
 */
export function Kanban<Row>(props: {
  columns: Column<Row>[]
  rows: Row[]
  /** The column the cards are grouped by. */
  groupBy: string
  /** The groups, and how many rows each holds. */
  groups: Record<string, number>
  getKey(row: Row): string
  onOpen?(row: Row): void
  onMove(row: Row, to: string): void
}) {
  const { columns, groupBy, groups, rows } = props
  const [over, setOver] = useState<string | null>(null)
  const names = Object.keys(groups)
  const title = columns[0]
  return (
    <div className="kit-kanban">
      {names.map((name) => {
        const held = rows.filter(
          (row) => String((row as Record<string, unknown>)[groupBy] ?? '') === name
        )
        return (
          <section
            key={name}
            role="list"
            aria-label={name}
            className="kit-kanban__column"
            data-over={over === name || undefined}
            onDragOver={(event) => {
              event.preventDefault()
              setOver(name)
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(event) => {
              event.preventDefault()
              setOver(null)
              const key = event.dataTransfer.getData('text/plain')
              const row = held.find((one) => props.getKey(one) === key)
              if (row) props.onMove(row, name)
            }}
          >
            <h2 className="kit-kanban__head">
              {name} <span className="kit-kanban__count">{groups[name]}</span>
            </h2>
            {held.map((row) => (
              <article
                key={props.getKey(row)}
                role="listitem"
                className="kit-kanban__card"
                draggable
              >
                <button
                  type="button"
                  className="kit-kanban__name"
                  onClick={() => props.onOpen?.(row)}
                  onDragStart={(event) =>
                    event.dataTransfer.setData('text/plain', props.getKey(row))
                  }
                >
                  {title?.text?.(row) ?? ''}
                </button>
                <Menu
                  label="Move to"
                  items={names
                    .filter((one) => one !== name)
                    .map((one) => ({ said: one, onClick: () => props.onMove(row, one) }))}
                />
              </article>
            ))}
          </section>
        )
      })}
    </div>
  )
}
