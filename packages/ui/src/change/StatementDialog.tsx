import { Button, Code, Group, Modal, ScrollArea, Stack, Table, Text } from '@mantine/core'
import { useLayer } from '../ui/layers.ts'
import { Refusal } from '../ui/Page.tsx'
import { wordsOf } from '../ui/words.ts'
import { change, destructive, statementOf, usePending } from './change.ts'

/** A value as the statement's own words: nothing is a SQL NULL, not an empty cell. */
const shown = (value: unknown) => (value === null || value === undefined ? 'NULL' : wordsOf(value))

/** The one dialog every write passes through: the statements, their values, and the answer. */
export function StatementDialog() {
  const pending = usePending()
  const statements = (pending?.statements ?? []).map(statementOf)
  useLayer(!!pending)
  return (
    <Modal opened={!!pending} onClose={change.cancel} title={pending?.title} size="xl" zIndex={400}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {statements.length === 1
            ? 'This statement runs'
            : `These ${statements.length} statements run`}{' '}
          as you, in one transaction.
        </Text>
        <ScrollArea.Autosize mah="50vh">
          <Stack gap="xs">
            {statements.map((one, at) => (
              <Stack gap={4} key={`${at}:${one.sql}`}>
                <Code block aria-label="Statement">
                  {one.sql}
                </Code>
                {!!one.parameters?.length && (
                  <Table withTableBorder fz="xs" aria-label="Values">
                    <Table.Tbody>
                      {one.parameters.map((value, n) => (
                        <Table.Tr key={`${n}:${shown(value)}`}>
                          <Table.Td w={48}>${n + 1}</Table.Td>
                          <Table.Td ff="monospace">{shown(value)}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
              </Stack>
            ))}
          </Stack>
        </ScrollArea.Autosize>
        {pending?.error ? <Refusal error={pending.error} /> : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={change.cancel}>
            Cancel
          </Button>
          <Button
            color={destructive(statements) ? 'red' : undefined}
            loading={pending?.running}
            onClick={() => void change.run()}
          >
            Run
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
