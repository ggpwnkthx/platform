import { Badge, Button, Group, ScrollArea, Stack, Table, Text } from '@mantine/core'
import { nameOf } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { Dialog, DialogActions } from '../ui/Overlay.tsx'
import { Loaded } from '../ui/Page.tsx'
import { readCsv } from './csv.ts'
import type { Table as DataTable } from './table.ts'

/** How many of the file's rows are shown before they are added. */
const SHOWN = 5

/**
 * A CSV file chosen to be added to a table, read before anything is written: which of its
 * columns are written to which columns of the table, which are left out and why, and the
 * first of its rows as they will be written. An empty cell leaves a column to its default.
 */
export function ImportCsv({ t, file, onClose }: { t: DataTable; file: File; onClose: () => void }) {
  const { presentations } = useSession()
  const table = nameOf(presentations, t.schema, t.table)
  const read = useRead(['csv', file.name, file.size, file.lastModified], async () =>
    readCsv(t, await file.text())
  )
  return (
    <Dialog opened title={`Add rows from ${file.name}`} onClose={onClose}>
      <Loaded query={read}>
        {(csv) => {
          const written = csv.fields.filter((field) => field.column)
          const count = csv.statements.length
          return (
            <Stack gap="sm">
              <Text size="sm">
                {count === 1
                  ? 'One row is added'
                  : `${count.toLocaleString('en-US')} rows are added`}{' '}
                to {table}, in one transaction.
              </Text>
              <Group gap="xs">
                {csv.fields.map((field) => (
                  <Badge key={field.name} color={field.column ? undefined : 'gray'}>
                    {field.column
                      ? `${field.name} → ${field.column.label}`
                      : `${field.name}: left out`}
                  </Badge>
                ))}
              </Group>
              <Text size="xs" c="dimmed">
                A column is written where the file and the table name it alike, and where you may
                write it. An empty cell leaves the column to its default.
                {csv.skipped.length > 0 &&
                  ` Left out: ${csv.skipped.join(', ')} — ${
                    csv.skipped.length === 1
                      ? 'the table has no such column'
                      : 'the table has no such columns'
                  }, or you may not write ${csv.skipped.length === 1 ? 'it' : 'them'}.`}
              </Text>
              <ScrollArea.Autosize mah="40vh">
                <Table withTableBorder fz="xs" aria-label="The first rows of the file">
                  <Table.Thead>
                    <Table.Tr>
                      {written.map((field) => (
                        <Table.Th key={field.name}>{field.column?.label}</Table.Th>
                      ))}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {csv.rows.slice(0, SHOWN).map((row, at) => (
                      <Table.Tr key={at}>
                        {written.map((field) => (
                          <Table.Td key={field.name}>{row[field.name] ?? ''}</Table.Td>
                        ))}
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </ScrollArea.Autosize>
              {count > SHOWN && (
                <Text size="xs" c="dimmed">
                  The first {SHOWN} of {count.toLocaleString('en-US')} rows are shown.
                </Text>
              )}
              <DialogActions onClose={onClose}>
                <Button
                  onClick={() => {
                    propose({
                      title: `Add ${count} rows from ${file.name}`,
                      statements: csv.statements,
                      said: [
                        `Add ${count === 1 ? 'one row' : `${count.toLocaleString('en-US')} rows`} to ${table}`,
                      ],
                      // A file is refused as a whole: the row that was refused is named, so
                      // that the file is mended at that row rather than read all through.
                      name: (at) => `row ${at + 1} of ${file.name}`,
                      verb: `Add ${count === 1 ? 'the row' : 'the rows'}`,
                      done: onClose,
                    })
                    onClose()
                  }}
                >
                  Add {count === 1 ? 'the row' : 'the rows'}
                </Button>
              </DialogActions>
            </Stack>
          )
        }}
      </Loaded>
    </Dialog>
  )
}
