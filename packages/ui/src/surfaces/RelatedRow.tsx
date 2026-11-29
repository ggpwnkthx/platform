import { useNavigate } from '@tanstack/react-router'
import { useColumns, useRow } from '../data/rows.ts'
import { Button } from '../kit/controls.tsx'
import { Drawer } from '../kit/dialog.tsx'
import { Actions } from '../kit/Page.tsx'
import { Note } from '../kit/text.tsx'

/**
 * The row a row points at, in a drawer over the page: its fields, as the reader may read
 * them, and the stamps PostgreSQL keeps of it.
 */
export function RelatedRow(props: { schema: string; table: string; id: string; onClose(): void }) {
  const { schema, table, id } = props
  const navigate = useNavigate()
  const columns = useColumns(`${schema}.${table}`)
  const row = useRow(schema, table, id)
  const fields = (columns.data ?? []).filter((column) => !column.system && !column.computed)
  return (
    <Drawer title={`${table} · ${id.slice(0, 8)}`} open onClose={props.onClose}>
      {row.data ? (
        fields.map((column) => (
          <Note key={column.name}>
            {column.label}:{' '}
            {column.type.cell({
              value: row.data?.[column.name],
              column,
              situation: 'row',
              options: { ...(column.renderers[column.name] ?? {}) },
            })}
          </Note>
        ))
      ) : (
        <Note>Reading…</Note>
      )}
      <Actions>
        <Button
          onClick={() =>
            void navigate({
              to: '/$resource/$key',
              params: { resource: `${schema}.${table}`, key: id },
            })
          }
        >
          Open the row
        </Button>
      </Actions>
    </Drawer>
  )
}
