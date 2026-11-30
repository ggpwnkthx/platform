/** @jsxImportSource react */
import { Stack } from './text.tsx'

/**
 * The rows that point at a row: under every relation that points at it, the rows that
 * stand on it. Each is a button, and the button opens that row.
 */
export function Pointing(props: {
  groups: { schema: string; table: string; rows: { id: string; label: string }[] }[]
  onOpen(schema: string, table: string, id: string): void
}) {
  const held = props.groups.filter((group) => group.rows.length)
  if (!held.length) return null
  return (
    <Stack>
      <p className="kit-note">Rows that point here</p>
      {held.map((group) => (
        <div key={`${group.schema}.${group.table}`} className="kit-pointing">
          <p className="kit-note">{group.table}</p>
          <ul className="kit-list">
            {group.rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="kit-list__item kit-list__item--link"
                  onClick={() => props.onOpen(group.schema, group.table, row.id)}
                >
                  {row.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Stack>
  )
}
