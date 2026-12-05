import { Group, Paper, Text } from '@mantine/core'
import { rowsById } from '@platform/core'
import { told } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { removeStatement } from './rowForm.ts'
import { staging } from './staging.ts'
import type { Table } from './table.ts'

/**
 * How many rows are in view, of how many there are: what a list of a table has read so far,
 * and what a list of rows already read shows. Every list says it the same way.
 */
export const RowCount = ({ read, of }: { read: number; of: number }) => (
  <Text size="xs" c="dimmed">
    {read === of ? `${of} ${of === 1 ? 'row' : 'rows'}` : `${read} of ${of} rows`}
  </Text>
)

/** The rows changed in the grid and not yet written: they are written as shown statements. */
export function Staged({
  count,
  statements,
}: {
  count: number
  statements: ReturnType<typeof staging.statements>
}) {
  return (
    <Paper withBorder p="xs" bg="var(--platform-staged)" role="status">
      <Group justify="space-between">
        <Text size="sm">
          {count === 1 ? 'One row is changed' : `${count} rows are changed`} and not yet written.
        </Text>
        <Group gap="xs">
          <ToolButton onClick={staging.forget}>Forget the changes</ToolButton>
          <ToolButton
            variant="filled"
            onClick={() =>
              propose({ title: 'Write the changed rows', statements, done: staging.forget })
            }
          >
            Review statements
          </ToolButton>
        </Group>
      </Group>
    </Paper>
  )
}

/** The rows chosen in the list: they are forgotten, or removed as shown statements. */
export function Chosen({ t, ids, done }: { t: Table; ids: string[]; done: () => void }) {
  const signed = useSession()
  return (
    <Paper withBorder p="xs" role="status">
      <Group justify="space-between">
        <Text size="sm">{ids.length} chosen</Text>
        <Group gap="xs">
          <ToolButton onClick={done}>Forget the choice</ToolButton>
          {t.mayDelete && (
            <DangerButton
              size="xs"
              onClick={async () => {
                // The rows are removed under the versions read with them: read them again, as they are now.
                const rows = await rowsById(
                  signed.db,
                  t.schema,
                  t.table,
                  ['id', 'version'],
                  ids
                ).catch((error) => {
                  told(error)
                  return []
                })
                propose({
                  title: `Remove ${rows.length} rows`,
                  statements: rows.map((row) => removeStatement(t, row)),
                  done,
                })
              }}
            >
              Remove them
            </DangerButton>
          )}
        </Group>
      </Group>
    </Paper>
  )
}
