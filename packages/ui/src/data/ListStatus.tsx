import { Button, Group, Paper, Text } from '@mantine/core'
import { rowsById } from '@platform/core'
import { told } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { removeStatement } from './rowForm.ts'
import { staging } from './staging.ts'
import type { Table } from './table.ts'

/** The rows changed in the grid and not yet written: they are written as shown statements. */
export function Staged({
  count,
  statements,
}: {
  count: number
  statements: ReturnType<typeof staging.statements>
}) {
  return (
    <Paper withBorder p="xs" bg="yellow.0" role="status">
      <Group justify="space-between">
        <Text size="sm">
          {count === 1 ? 'One row is changed' : `${count} rows are changed`} and not yet written.
        </Text>
        <Group gap="xs">
          <Button size="xs" variant="default" onClick={staging.forget}>
            Forget the changes
          </Button>
          <Button
            size="xs"
            onClick={() =>
              propose({ title: 'Write the changed rows', statements, done: staging.forget })
            }
          >
            Review statements
          </Button>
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
          <Button size="xs" variant="default" onClick={done}>
            Forget the choice
          </Button>
          {t.mayDelete && (
            <Button
              size="xs"
              color="red"
              variant="light"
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
            </Button>
          )}
        </Group>
      </Group>
    </Paper>
  )
}
